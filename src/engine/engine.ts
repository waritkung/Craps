// Pure-function craps engine. Given a phase, point, ATS state, current bets,
// and a roll, computes the new state and a per-bet resolution.
//
// Convention: every bet's `returned` field is what flows back to the bankroll.
// Lost bets return 0; pushed bets return the stake; standing bets keep the stake
// on the table (returned = 0, but the bet remains in the bet map — the engine
// doesn't mutate the bet map, it just signals via state which bets are kept).

import {
  ATS_SMALL,
  ATS_TALL,
  type BetMap,
  type BetResult,
  type BetSpotId,
  type DieFace,
  type GamePhase,
  type PointNumber,
  type Roll,
  type RollResolution,
  type RollTotal,
} from './types';
import {
  ATS_PAYOUT,
  computeWinnings,
  FIELD_PAYOUT_12,
  FIELD_PAYOUT_2,
  FIELD_PAYOUT_OTHER,
  HORN_NET_MULT,
  CNE_NET_MULT,
  floorToCents,
} from './payouts';

/** Roll two dice with Math.random. Replaceable for testing. */
export function rollDice(): Roll {
  const d = (): DieFace => (Math.floor(Math.random() * 6) + 1) as DieFace;
  return [d(), d()];
}

/** Sum of a roll. */
export function totalOf(roll: Roll): RollTotal {
  return (roll[0] + roll[1]) as RollTotal;
}

/** Whether a roll is a "hard way" — both dice equal. */
export function isHardWay(roll: Roll): boolean {
  return roll[0] === roll[1];
}

/** True if total is one of the box numbers (4,5,6,8,9,10). */
export function isPointNumber(total: number): total is PointNumber {
  return total === 4 || total === 5 || total === 6 || total === 8 || total === 9 || total === 10;
}

interface EngineInput {
  phase: GamePhase;
  point: PointNumber | null;
  /** ATS hits accumulated for the current shooter (resets on seven-out). */
  atsHits: ReadonlyArray<RollTotal>;
  /** Whether ATS bets were placed before the shooter's first roll. ATS bets locked-in once shooter starts. */
  bets: BetMap;
  /** Map of come bets that have traveled to come-points. Key = come point number. */
  comePoints: Partial<Record<PointNumber, number>>;
  /** Map of don't-come bets traveling on come-points. */
  dontComePoints: Partial<Record<PointNumber, number>>;
  roll: Roll;
}

interface EngineOutput {
  resolution: RollResolution;
  /** New bet map after resolution. Won/lost/pushed line bets removed; standing bets kept. */
  betsAfter: BetMap;
  /** New come-points map. */
  comePointsAfter: Partial<Record<PointNumber, number>>;
  dontComePointsAfter: Partial<Record<PointNumber, number>>;
}

/**
 * Resolve one roll against the current state. Returns new state + per-bet results.
 * This is the canonical "apply a roll" function. UI just renders the output.
 */
export function resolveRoll(input: EngineInput): EngineOutput {
  const { phase, point, atsHits, bets, comePoints, dontComePoints, roll } = input;
  const total = totalOf(roll);
  const hard = isHardWay(roll);

  const results: BetResult[] = [];
  const betsAfter: BetMap = { ...bets };
  const newComePoints: Partial<Record<PointNumber, number>> = { ...comePoints };
  const newDontComePoints: Partial<Record<PointNumber, number>> = { ...dontComePoints };

  let bankrollDelta = 0;

  // Helper to record a bet result and return its stake to the bankroll if applicable.
  function record(
    spot: BetSpotId,
    stake: number,
    state: BetResult['state'],
    winnings: number,
  ): void {
    const returned = state === 'won' ? stake + winnings : state === 'push' ? stake : 0;
    const net = state === 'won' ? winnings : state === 'lost' ? -stake : 0;
    bankrollDelta += returned;
    results.push({ spot, stake, returned, net, state });
    // Remove resolved bets from the bet map (won/lost/push). Standing bets stay.
    if (state !== 'standing') {
      delete betsAfter[spot];
    }
  }

  /**
   * "Stays-up" win: the bet keeps its stake on the table for the next roll.
   * Only the winnings flow back to the bankroll; the stake stays in betsAfter.
   * Used by Field, Pass Line, Don't Pass, and the Come / Don't Come spots
   * (when they win without travelling) so the player doesn't have to re-place
   * the bet every round.
   */
  function recordStaysUp(spot: BetSpotId, stake: number, winnings: number): void {
    bankrollDelta += winnings;
    results.push({ spot, stake, returned: winnings, net: winnings, state: 'won' });
    // Stake remains on the table — betsAfter already has it from the spread copy.
  }

  /**
   * "Stays-up" push: the bet ties (e.g. don't-pass / don't-come on a 12 in
   * Vegas "bar 12" rules). Stake stays on the table for the next roll, no
   * money moves. Without this the engine would refund the stake AND remove
   * the bet, forcing the player to re-place a contract bet that never lost.
   */
  function recordPushStaysUp(spot: BetSpotId, stake: number): void {
    results.push({ spot, stake, returned: 0, net: 0, state: 'push' });
    // No bankroll change; stake stays in betsAfter.
  }

  // ---- Pass Line ----
  // Pass Line wins (come-out 7/11 OR point made) leave the stake on the table
  // so the player keeps a line bet across the next come-out without re-placing.
  const passStake = bets['pass-line'] ?? 0;
  if (passStake > 0) {
    if (phase === 'come-out') {
      if (total === 7 || total === 11) recordStaysUp('pass-line', passStake, passStake);
      else if (total === 2 || total === 3 || total === 12) record('pass-line', passStake, 'lost', 0);
      else record('pass-line', passStake, 'standing', 0);
    } else {
      // Point phase
      if (total === point) recordStaysUp('pass-line', passStake, passStake);
      else if (total === 7) record('pass-line', passStake, 'lost', 0);
      else record('pass-line', passStake, 'standing', 0);
    }
  }

  // ---- Don't Pass ----
  // Symmetric to Pass Line: wins leave the stake up for the next roll.
  const dpStake = bets['dont-pass'] ?? 0;
  if (dpStake > 0) {
    if (phase === 'come-out') {
      if (total === 2 || total === 3) recordStaysUp('dont-pass', dpStake, dpStake);
      else if (total === 7 || total === 11) record('dont-pass', dpStake, 'lost', 0);
      else if (total === 12) recordPushStaysUp('dont-pass', dpStake); // bar 12 — stake stays
      else record('dont-pass', dpStake, 'standing', 0);
    } else {
      if (total === 7) recordStaysUp('dont-pass', dpStake, dpStake);
      else if (total === point) record('dont-pass', dpStake, 'lost', 0);
      else record('dont-pass', dpStake, 'standing', 0);
    }
  }

  // ---- Pass Odds (only resolves on point phase) ----
  const passOddsStake = bets['pass-odds'] ?? 0;
  if (passOddsStake > 0 && phase === 'point' && point != null) {
    if (total === point) {
      const w = computeWinnings('pass-odds', passOddsStake, { point, comePoint: null });
      record('pass-odds', passOddsStake, 'won', w);
    } else if (total === 7) {
      record('pass-odds', passOddsStake, 'lost', 0);
    } else {
      record('pass-odds', passOddsStake, 'standing', 0);
    }
  }

  // ---- Don't Pass Odds ----
  const dpOddsStake = bets['dont-pass-odds'] ?? 0;
  if (dpOddsStake > 0 && phase === 'point' && point != null) {
    if (total === 7) {
      const w = computeWinnings('dont-pass-odds', dpOddsStake, { point, comePoint: null });
      record('dont-pass-odds', dpOddsStake, 'won', w);
    } else if (total === point) {
      record('dont-pass-odds', dpOddsStake, 'lost', 0);
    } else {
      record('dont-pass-odds', dpOddsStake, 'standing', 0);
    }
  }

  // ---- Come point bets (already traveled) — must resolve BEFORE the come
  // bet itself, otherwise a new come bet that travels to a number whose old
  // come-point is also resolving on this roll would be wiped together with
  // the old amount when we `delete newComePoints[num]`.
  // The flat come-point pays 1:1; any odds bet placed behind it resolves
  // separately at true odds (handled in the come-odds loop below).
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const stake = comePoints[num] ?? 0;
    if (stake <= 0) continue;
    if (total === num) {
      // Wins 1:1
      bankrollDelta += stake + stake;
      results.push({
        spot: 'come',
        stake,
        returned: stake + stake,
        net: stake,
        state: 'won',
        pointNumber: num,
      });
      delete newComePoints[num];
    } else if (total === 7) {
      results.push({
        spot: 'come',
        stake,
        returned: 0,
        net: -stake,
        state: 'lost',
        pointNumber: num,
      });
      delete newComePoints[num];
    }
    // else: stays standing, nothing recorded
  }

  // ---- Come odds (placed behind a travelled come-point) — pay TRUE odds. ----
  // Casino convention: come odds are "off" on come-out. The flat come point
  // is still on (it wins on its number, loses on a 7), but the odds doesn't
  // pay on a win and isn't risked on a 7 — the stake is just returned. In
  // point phase the odds is fully live (pay true odds on the number, lose
  // on a 7).
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const id = `come-odds-${num}` as const;
    const stake = bets[id] ?? 0;
    if (stake <= 0) continue;
    if (phase === 'come-out') {
      // Off — return the odds whenever the parent come point resolves
      // (either won on the number or lost on a 7) so the player isn't
      // left holding a wager whose host bet has just disappeared.
      if (total === num || total === 7) {
        record(id, stake, 'push', 0);
      }
      // else: standing — bet stays on the table for the next roll.
    } else {
      if (total === num) {
        const w = computeWinnings(id, stake, { point: num, comePoint: num });
        record(id, stake, 'won', w);
      } else if (total === 7) {
        record(id, stake, 'lost', 0);
      }
      // else: standing — bet stays on the table for the next roll.
    }
  }

  // ---- Don't-come point bets — same ordering rationale as above. ----
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const stake = dontComePoints[num] ?? 0;
    if (stake <= 0) continue;
    if (total === 7) {
      bankrollDelta += stake + stake;
      results.push({
        spot: 'dont-come',
        stake,
        returned: stake + stake,
        net: stake,
        state: 'won',
        pointNumber: num,
      });
      delete newDontComePoints[num];
    } else if (total === num) {
      results.push({
        spot: 'dont-come',
        stake,
        returned: 0,
        net: -stake,
        state: 'lost',
        pointNumber: num,
      });
      delete newDontComePoints[num];
    }
  }

  // ---- Don't-come odds — pay REVERSE-TRUE odds (lay against the number). ----
  // Casino convention: don't-come odds are ALWAYS on — including during the
  // come-out. The dark-side player is laying against the number, so leaving
  // the odds live on come-out doesn't hand the house any extra edge.
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const id = `dont-come-odds-${num}` as const;
    const stake = bets[id] ?? 0;
    if (stake <= 0) continue;
    if (total === 7) {
      const w = computeWinnings(id, stake, { point: num, comePoint: num });
      record(id, stake, 'won', w);
    } else if (total === num) {
      record(id, stake, 'lost', 0);
    }
    // else: standing.
  }

  // ---- Come bet (placed in 'come' spot) — runs AFTER come-point resolution. ----
  // 11 leaves the stake up for the next roll. 7 wins but returns the stake
  // to the bankroll — a 7 also wipes any travelled come-points (seven-out
  // semantics on the right side of the table), so leaving a fresh come stake
  // up for the next roll would be confusing.
  const comeStake = bets['come'] ?? 0;
  if (comeStake > 0) {
    // Come bets only operate in point phase (table convention).
    if (total === 7) {
      record('come', comeStake, 'won', comeStake);
    } else if (total === 11) {
      recordStaysUp('come', comeStake, comeStake);
    } else if (total === 2 || total === 3 || total === 12) {
      record('come', comeStake, 'lost', 0);
    } else if (isPointNumber(total)) {
      // Travel to come-point. Remove from come spot. The old come-point on
      // this number (if any) was already resolved & deleted above, so this
      // assignment cleanly seeds the new traveled stake.
      newComePoints[total] = (newComePoints[total] ?? 0) + comeStake;
      delete betsAfter['come'];
      // `pointNumber: total` tags this as a TRAVEL event (a standing
      // come-bet result with a point number means "moved to that point"),
      // letting the UI animate a chip from the COME banner to the
      // place-N cell rather than just snapping the chip into place.
      results.push({
        spot: 'come',
        stake: comeStake,
        returned: 0,
        net: 0,
        state: 'standing',
        pointNumber: total,
      });
    } else {
      results.push({ spot: 'come', stake: comeStake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Don't Come bet — runs AFTER dont-come-point resolution. ----
  // Same stays-up rule as Come: a win on the dont-come spot itself keeps
  // the wager up. (Travelled wagers are tracked via dontComePoints, not here.)
  const dcStake = bets['dont-come'] ?? 0;
  if (dcStake > 0) {
    if (total === 2 || total === 3) recordStaysUp('dont-come', dcStake, dcStake);
    else if (total === 7 || total === 11) record('dont-come', dcStake, 'lost', 0);
    else if (total === 12) recordPushStaysUp('dont-come', dcStake); // bar 12 — stake stays
    else if (isPointNumber(total)) {
      newDontComePoints[total] = (newDontComePoints[total] ?? 0) + dcStake;
      delete betsAfter['dont-come'];
      // Travel tag — see Come-bet branch above.
      results.push({
        spot: 'dont-come',
        stake: dcStake,
        returned: 0,
        net: 0,
        state: 'standing',
        pointNumber: total,
      });
    } else {
      results.push({ spot: 'dont-come', stake: dcStake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Place bets (only resolve in point phase; they're "off" on come-out) ----
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const placeId = `place-${num}` as const;
    const stake = bets[placeId] ?? 0;
    if (stake <= 0) continue;
    if (phase === 'come-out') {
      // Place bets are "off" on come-out by default. Stand.
      results.push({ spot: placeId, stake, returned: 0, net: 0, state: 'standing' });
      continue;
    }
    if (total === num) {
      const w = computeWinnings(placeId, stake, { point, comePoint: null });
      bankrollDelta += stake + w;
      results.push({ spot: placeId, stake, returned: stake + w, net: w, state: 'won' });
      // Place bets stay up after a win — return only the winnings, keep the stake on the table.
      // (Equivalent to: returned = w, stake stays. We model it as won + re-staked.)
      // To keep the model simple we treat the win as paid-and-stays: bankroll gets w,
      // and we leave the stake in betsAfter (don't delete).
      // Adjust: bankrollDelta should be just `w` here, returned should be `w`, and stake stays.
      // Recompute:
      bankrollDelta -= stake + w; // undo above
      bankrollDelta += w;
      results[results.length - 1] = {
        spot: placeId,
        stake,
        returned: w, // only winnings flow back
        net: w,
        state: 'won',
      };
      // Don't delete betsAfter[placeId] — bet stays up.
      betsAfter[placeId] = stake;
    } else if (total === 7) {
      results.push({ spot: placeId, stake, returned: 0, net: -stake, state: 'lost' });
      delete betsAfter[placeId];
    } else {
      results.push({ spot: placeId, stake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Buy bets (like place, but paying true odds; standing in this sim) ----
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const buyId = `buy-${num}` as const;
    const stake = bets[buyId] ?? 0;
    if (stake <= 0) continue;
    if (phase === 'come-out') {
      results.push({ spot: buyId, stake, returned: 0, net: 0, state: 'standing' });
      continue;
    }
    if (total === num) {
      const w = computeWinnings(buyId, stake, { point, comePoint: null });
      bankrollDelta += w;
      results.push({ spot: buyId, stake, returned: w, net: w, state: 'won' });
      betsAfter[buyId] = stake; // bet stays up
    } else if (total === 7) {
      results.push({ spot: buyId, stake, returned: 0, net: -stake, state: 'lost' });
      delete betsAfter[buyId];
    } else {
      results.push({ spot: buyId, stake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Lay bets (win on 7 before the number) ----
  for (const num of [4, 5, 6, 8, 9, 10] as const) {
    const layId = `lay-${num}` as const;
    const stake = bets[layId] ?? 0;
    if (stake <= 0) continue;
    // Lay bets typically work on come-out too — they're "always on" by default. We allow them.
    if (total === 7) {
      const w = computeWinnings(layId, stake, { point, comePoint: null });
      bankrollDelta += w;
      results.push({ spot: layId, stake, returned: w, net: w, state: 'won' });
      betsAfter[layId] = stake; // stays up by default
    } else if (total === num) {
      results.push({ spot: layId, stake, returned: 0, net: -stake, state: 'lost' });
      delete betsAfter[layId];
    } else {
      results.push({ spot: layId, stake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Horn (one-roll, 4-way split on 2/3/11/12) — wins stay up. ----
  const hornStake = bets['horn'] ?? 0;
  if (hornStake > 0) {
    if (total === 2 || total === 3 || total === 11 || total === 12) {
      const mult = HORN_NET_MULT[total as 2 | 3 | 11 | 12];
      const w = floorToCents(hornStake * mult);
      recordStaysUp('horn', hornStake, w);
    } else {
      record('horn', hornStake, 'lost', 0);
    }
  }

  // ---- C&E (Craps & Eleven) — wins stay up. ----
  const cneStake = bets['cne'] ?? 0;
  if (cneStake > 0) {
    if (total === 2 || total === 3 || total === 11 || total === 12) {
      const mult = CNE_NET_MULT[total as 2 | 3 | 11 | 12];
      const w = floorToCents(cneStake * mult);
      recordStaysUp('cne', cneStake, w);
    } else {
      record('cne', cneStake, 'lost', 0);
    }
  }

  // ---- Field (one-roll). Wins leave the stake up for the next roll. ----
  const fieldStake = bets['field'] ?? 0;
  if (fieldStake > 0) {
    if (total === 2) {
      const w = fieldStake * FIELD_PAYOUT_2;
      recordStaysUp('field', fieldStake, w);
    } else if (total === 12) {
      const w = fieldStake * FIELD_PAYOUT_12;
      recordStaysUp('field', fieldStake, w);
    } else if (total === 3 || total === 4 || total === 9 || total === 10 || total === 11) {
      const w = fieldStake * FIELD_PAYOUT_OTHER;
      recordStaysUp('field', fieldStake, w);
    } else {
      record('field', fieldStake, 'lost', 0);
    }
  }

  // ---- Hard ways ----
  for (const num of [4, 6, 8, 10] as const) {
    const id = `hard-${num}` as const;
    const stake = bets[id] ?? 0;
    if (stake <= 0) continue;
    if (total === num && hard) {
      const w = computeWinnings(id, stake, { point: null, comePoint: null });
      bankrollDelta += w; // pay winnings, leave stake up
      results.push({ spot: id, stake, returned: w, net: w, state: 'won' });
      betsAfter[id] = stake; // stays
    } else if (total === num || total === 7) {
      // Lost: rolled the number the easy way, OR a 7 came.
      results.push({ spot: id, stake, returned: 0, net: -stake, state: 'lost' });
      delete betsAfter[id];
    } else {
      results.push({ spot: id, stake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- One-roll propositions ----
  const propMap: Array<{ id: BetSpotId; condition: (t: RollTotal) => boolean }> = [
    { id: 'any-7', condition: t => t === 7 },
    { id: 'any-craps', condition: t => t === 2 || t === 3 || t === 12 },
    { id: 'prop-2', condition: t => t === 2 },
    { id: 'prop-3', condition: t => t === 3 },
    { id: 'prop-11', condition: t => t === 11 },
    { id: 'prop-12', condition: t => t === 12 },
    // 'eleven' is the E-circle shortcut — same condition/payout as prop-11
    // but resolved as its own bet so the two stakes don't co-mingle.
    { id: 'eleven', condition: t => t === 11 },
  ];
  // One-roll props: SEVEN / Any-Craps / 2 / 3 / 11 / 12 / Eleven shortcut.
  // Wins keep the stake up so the player doesn't have to re-place after each
  // hit; losses clear the bet as before.
  for (const { id, condition } of propMap) {
    const stake = bets[id] ?? 0;
    if (stake <= 0) continue;
    if (condition(total)) {
      const w = computeWinnings(id, stake, { point: null, comePoint: null });
      recordStaysUp(id, stake, w);
    } else {
      record(id, stake, 'lost', 0);
    }
  }

  // ---- ATS bets ----
  // ATS bets pay when the player hits every number in their set BEFORE any 7.
  // Any 7 — come-out OR point-phase — ends the run and loses an active bet.
  // (sevenOut, defined elsewhere as phase==='point' && total===7, is the
  // craps-rules notion; for ATS we want every 7.)
  const sevenOut = phase === 'point' && total === 7;
  const sevenRolled = total === 7;

  // Only track ATS hits if at least one ATS bet is on the table for this roll.
  // Without that gate, a player could "pre-load" their tracker by rolling many
  // times before placing a Small/Tall/All bet — defeating the bonus's purpose.
  const hasAtsBet =
    (bets['ats-small'] ?? 0) > 0 ||
    (bets['ats-tall'] ?? 0) > 0 ||
    (bets['ats-all'] ?? 0) > 0;

  // Compute new ATS hits *before* deciding payouts.
  //   - With an active bet: any 7 resets, otherwise add the rolled number.
  //   - Without an active bet: hits stay frozen (no pre-loading) except a true
  //     seven-out wipes them as game-state hygiene between shooters.
  let atsHitsAfter: RollTotal[];
  if (!hasAtsBet) {
    atsHitsAfter = sevenOut ? [] : [...atsHits];
  } else if (sevenRolled) {
    atsHitsAfter = [];
  } else {
    atsHitsAfter = Array.from(new Set([...atsHits, total]));
  }

  // Determine if Small/Tall/All have just completed on this roll.
  const smallComplete = ATS_SMALL.every(n => atsHitsAfter.includes(n));
  const tallComplete = ATS_TALL.every(n => atsHitsAfter.includes(n));
  const allComplete = smallComplete && tallComplete;

  const wasSmallComplete = ATS_SMALL.every(n => atsHits.includes(n));
  const wasTallComplete = ATS_TALL.every(n => atsHits.includes(n));
  const wasAllComplete = wasSmallComplete && wasTallComplete;

  // Small
  const smallStake = bets['ats-small'] ?? 0;
  if (smallStake > 0) {
    if (sevenRolled) {
      record('ats-small', smallStake, 'lost', 0);
    } else if (smallComplete && !wasSmallComplete) {
      record('ats-small', smallStake, 'won', smallStake * ATS_PAYOUT.small);
    } else {
      // standing
      results.push({ spot: 'ats-small', stake: smallStake, returned: 0, net: 0, state: 'standing' });
    }
  }
  const tallStake = bets['ats-tall'] ?? 0;
  if (tallStake > 0) {
    if (sevenRolled) {
      record('ats-tall', tallStake, 'lost', 0);
    } else if (tallComplete && !wasTallComplete) {
      record('ats-tall', tallStake, 'won', tallStake * ATS_PAYOUT.tall);
    } else {
      results.push({ spot: 'ats-tall', stake: tallStake, returned: 0, net: 0, state: 'standing' });
    }
  }
  const allStake = bets['ats-all'] ?? 0;
  if (allStake > 0) {
    if (sevenRolled) {
      record('ats-all', allStake, 'lost', 0);
    } else if (allComplete && !wasAllComplete) {
      record('ats-all', allStake, 'won', allStake * ATS_PAYOUT.all);
    } else {
      results.push({ spot: 'ats-all', stake: allStake, returned: 0, net: 0, state: 'standing' });
    }
  }

  // ---- Phase transition ----
  let phaseAfter: GamePhase = phase;
  let pointAfter: PointNumber | null = point;

  if (phase === 'come-out') {
    if (isPointNumber(total)) {
      phaseAfter = 'point';
      pointAfter = total;
    }
    // 7, 11, 2, 3, 12 stay in come-out (already resolved pass/dont-pass above).
  } else {
    // point phase
    if (total === point || total === 7) {
      // Point made or sevened-out: back to come-out, point cleared.
      phaseAfter = 'come-out';
      pointAfter = null;
    }
  }

  // On seven-out, all come-points and dont-come-points are wiped (they should already be by the loops above).
  // Place bets on a 7 are also already handled.

  return {
    resolution: {
      roll,
      total,
      results,
      bankrollDelta,
      phaseAfter,
      pointAfter,
      sevenOut,
      atsHitsAfter,
    },
    betsAfter,
    comePointsAfter: newComePoints,
    dontComePointsAfter: newDontComePoints,
  };
}
