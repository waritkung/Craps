// Zustand store: bankroll, bets, dice, history, persistence.
// All gameplay actions go through here; engine is called only inside `roll()`.

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  type BetMap,
  type BetSpotId,
  type CashEntry,
  type GamePhase,
  type HistoryEntry,
  type PointNumber,
  type Roll,
  type RollTotal,
} from '../engine/types';
import { resolveRoll, rollDice } from '../engine/engine';
import { floorToCents } from '../engine/payouts';
import { type ChipValue } from '../engine/chips';

const STARTING_BANKROLL = 200;

interface State {
  // Money
  bankroll: number;
  // Bet placement
  bets: BetMap;
  /** Come bets that have traveled to come-points. */
  comePoints: Partial<Record<PointNumber, number>>;
  dontComePoints: Partial<Record<PointNumber, number>>;
  /** Bets snapshot from the previous resolved round, used for "Repeat". */
  lastRoundBets: BetMap | null;
  lastRoundComePoints: Partial<Record<PointNumber, number>> | null;
  lastRoundDontComePoints: Partial<Record<PointNumber, number>> | null;

  // Game state
  phase: GamePhase;
  point: PointNumber | null;
  atsHits: RollTotal[];
  lastRoll: Roll | null;
  lastTotal: RollTotal | null;
  isRolling: boolean;

  // UI selection
  selectedChip: ChipValue | null;

  /**
   * Stack of chip placements made since the last roll. Each entry records the
   * spot and value of one placement; `undoLastBet` pops the top and reverses
   * it. Cleared on roll() so you can't undo bets from a previous round.
   * Also cleared by any other action that rebalances the table (move, remove,
   * clear, repeat) — those leave the stack in an inconsistent state.
   */
  undoStack: Array<{ spot: BetSpotId; value: ChipValue }>;

  /**
   * Bets that are physically locked on the table (contract bets). Locked bets
   * cannot be moved, removed, undone, or cleared by any action. A bet becomes
   * locked when:
   *   - puck transitions OFF→ON and a pass-line bet exists at that moment.
   * The lock is automatically released when the underlying bet is no longer
   * on the table (i.e. after the engine resolves and removes it).
   */
  lockedBets: BetSpotId[];

  /**
   * Come / Don't-Come point numbers that are currently mid-travel-animation
   * (the player's banner chip is flying to its newly-established
   * come-point). While a number is listed here the corresponding
   * `<ComeStrip>` hides its locked chip so the player sees the travelling
   * chip arrive cleanly rather than the destination chip pre-rendered.
   * Cleared by `clearPendingTravel(...)` once the overlay's travel
   * animation finishes (or by any action that wipes the table, so a
   * stranded entry can't outlive its bet).
   */
  pendingTravels: {
    come: PointNumber[];
    dontCome: PointNumber[];
  };

  // History
  history: HistoryEntry[];
  cashHistory: CashEntry[];
}

interface Actions {
  selectChip: (value: ChipValue | null) => void;
  /** Place the currently selected chip on a bet spot (deducts from bankroll). */
  placeChip: (spot: BetSpotId) => boolean;
  /** Place a specific chip value on a spot (used by drag-and-drop from rack). */
  placeSpecificChip: (spot: BetSpotId, value: ChipValue) => boolean;
  /** Move an existing bet from one spot to another (no bankroll change). */
  moveBet: (from: BetSpotId, to: BetSpotId) => void;
  /** Remove a whole bet from a spot, refunding to bankroll. */
  removeBet: (spot: BetSpotId) => void;
  /** Remove the topmost chip from a bet spot (refunds to bankroll). */
  removeOneChip: (spot: BetSpotId) => void;
  /** Clear all bets currently on the table, refunding stakes. */
  clearAllBets: () => void;
  /** Repeat the bets from the previous resolved round, if affordable. */
  repeatLastBets: () => void;
  /** Undo the most recent chip placement (pops the top of the undo stack). */
  undoLastBet: () => void;

  /** Notify the store that a come/dont-come travel animation has finished
   *  for the given point — the strip can now reveal its locked chip. */
  clearPendingTravel: (kind: 'come' | 'dont-come', point: PointNumber) => void;

  /** Add money to the bankroll. */
  addMoney: (amount: number) => void;
  /** Cash out: zero the bankroll, log the event. */
  cashOut: () => number;

  /** Trigger a dice roll: applies engine, updates state, animates briefly. */
  roll: () => Promise<void>;

  /** Reset the entire game (used by a hidden dev button or future reset). */
  reset: () => void;
}

export type GameStore = State & Actions;

const initialState: State = {
  bankroll: STARTING_BANKROLL,
  bets: {},
  comePoints: {},
  dontComePoints: {},
  lastRoundBets: null,
  lastRoundComePoints: null,
  lastRoundDontComePoints: null,
  phase: 'come-out',
  point: null,
  atsHits: [],
  lastRoll: null,
  lastTotal: null,
  isRolling: false,
  selectedChip: 5,
  undoStack: [],
  lockedBets: [],
  pendingTravels: { come: [], dontCome: [] },
  history: [],
  cashHistory: [],
};

const ATS_SPOTS: ReadonlyArray<BetSpotId> = ['ats-small', 'ats-tall', 'ats-all'];

/**
 * Whether a bet spot is locked from modification (i.e. fresh chips cannot be
 * placed there).
 *
 * Locking rules:
 * - **Come / Don't Come** — locked during come-out (they need a point to make
 *   sense — they travel to a come-point on the next roll).
 * - **Pass Line / Don't Pass** — when the puck is ON (point phase), only
 *   editable if a bet already exists on that spot. With no bet, the spot is
 *   locked: a fresh wager has to wait for the next come-out.
 * - **Pass Odds / Don't Pass Odds** — only editable when the puck is ON AND
 *   the matching flat bet (pass-line or dont-pass) is on the table. Otherwise
 *   locked.
 * - **ATS family (small / tall / all)** — when ANY ATS bet is locked (a prior
 *   contract is still being tracked), all three ATS spots are locked. New
 *   ATS wagers can only start while no ATS contract is in progress, so a
 *   player can't join a contract midway through it.
 *
 * Note: this is distinct from `isBetLocked`, which checks whether an existing
 * bet on a spot is a *contract* bet that cannot be removed.
 */
export function isSpotLocked(
  spot: BetSpotId,
  phase: GamePhase,
  bets: BetMap = {},
  lockedBets: ReadonlyArray<BetSpotId> = [],
): boolean {
  if (spot === 'come' || spot === 'dont-come') {
    return phase === 'come-out';
  }
  if (spot === 'pass-line') {
    return phase === 'point' && (bets['pass-line'] ?? 0) <= 0;
  }
  if (spot === 'dont-pass') {
    return phase === 'point' && (bets['dont-pass'] ?? 0) <= 0;
  }
  if (spot === 'pass-odds') {
    return !(phase === 'point' && (bets['pass-line'] ?? 0) > 0);
  }
  if (spot === 'dont-pass-odds') {
    return !(phase === 'point' && (bets['dont-pass'] ?? 0) > 0);
  }
  if (ATS_SPOTS.includes(spot)) {
    // Family lock — any locked ATS bet locks the OTHER (empty) ATS spots from
    // new wagers. A spot that already carries its own bet isn't dimmed: the
    // bet itself is contract-locked via `isBetLocked`, and dimming the spot
    // would just hide the player's existing chips behind a "disabled" style.
    const spotEmpty = (bets[spot] ?? 0) === 0;
    if (spotEmpty && lockedBets.some((id) => ATS_SPOTS.includes(id))) return true;
  }
  return false;
}

/**
 * Whether the bet currently on `spot` is a locked contract bet — meaning it
 * cannot be removed, moved, undone, or cleared. Used by every "remove" path.
 */
export function isBetLocked(spot: BetSpotId, lockedBets: ReadonlyArray<BetSpotId>): boolean {
  return lockedBets.includes(spot);
}

/**
 * Whether a bet on `spot` is currently "off" given the game `phase`.
 *
 * An off bet is on the table but doesn't resolve in the normal way:
 *   - Place / Buy bets are off on come-out (they don't pay on their number
 *     and aren't lost on a 7).
 *   - Come odds are off on come-out (the parent come-point still resolves,
 *     but the odds is just returned if so).
 *
 * Don't-come odds are intentionally NOT included here — by casino
 * convention dark-side odds are always on, including during the come-out.
 *
 * The UI uses this to render a clearly-different "OFF" badge on the chip
 * so the player can tell at a glance the bet is not live this roll.
 */
export function isBetOff(spot: BetSpotId, phase: GamePhase): boolean {
  if (phase !== 'come-out') return false;
  if (/^(?:place|buy)-(?:4|5|6|8|9|10)$/.test(spot)) return true;
  if (/^come-odds-(?:4|5|6|8|9|10)$/.test(spot)) return true;
  return false;
}

/** Sum of all bet stakes currently on the table (incl. travelled come/don't-come). */
export function totalAtRisk(s: Pick<State, 'bets' | 'comePoints' | 'dontComePoints'>): number {
  let total = 0;
  for (const v of Object.values(s.bets)) total += v ?? 0;
  for (const v of Object.values(s.comePoints)) total += v ?? 0;
  for (const v of Object.values(s.dontComePoints)) total += v ?? 0;
  return total;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export const useGameStore = create<GameStore>()(
  persist(
    (set, get) => ({
      ...initialState,

      selectChip: (value) => set({ selectedChip: value }),

      placeChip: (spot) => {
        const s = get();
        const chip = s.selectedChip;
        if (chip == null) return false;
        return get().placeSpecificChip(spot, chip);
      },

      placeSpecificChip: (spot, value) => {
        const s = get();
        if (s.bankroll < value) return false;
        if (s.isRolling) return false;
        if (isSpotLocked(spot, s.phase, s.bets, s.lockedBets)) return false;
        // Contract bets cannot be added to.
        if (isBetLocked(spot, s.lockedBets)) return false;
        set({
          bankroll: s.bankroll - value,
          bets: { ...s.bets, [spot]: (s.bets[spot] ?? 0) + value },
          undoStack: [...s.undoStack, { spot, value }],
        });
        return true;
      },

      moveBet: (from, to) => {
        const s = get();
        if (s.isRolling) return;
        if (from === to) return;
        if (
          isSpotLocked(from, s.phase, s.bets, s.lockedBets) ||
          isSpotLocked(to, s.phase, s.bets, s.lockedBets)
        )
          return;
        // Contract bets cannot be moved off their spot.
        if (isBetLocked(from, s.lockedBets)) return;
        const amount = s.bets[from] ?? 0;
        if (amount <= 0) return;
        const next: BetMap = { ...s.bets };
        delete next[from];
        next[to] = (next[to] ?? 0) + amount;
        // Moving invalidates per-chip undo entries (their spots may not match).
        set({ bets: next, undoStack: [] });
      },

      removeBet: (spot) => {
        const s = get();
        if (s.isRolling) return;
        if (isSpotLocked(spot, s.phase, s.bets, s.lockedBets)) return;
        if (isBetLocked(spot, s.lockedBets)) return;
        const amount = s.bets[spot] ?? 0;
        if (amount <= 0) return;
        const next: BetMap = { ...s.bets };
        delete next[spot];
        set({
          bankroll: s.bankroll + amount,
          bets: next,
          undoStack: [],
        });
      },

      removeOneChip: (spot) => {
        const s = get();
        if (isSpotLocked(spot, s.phase, s.bets, s.lockedBets)) return;
        if (isBetLocked(spot, s.lockedBets)) return;
        const current = s.bets[spot] ?? 0;
        if (current <= 0) return;
        const cleaned: BetMap = { ...s.bets };
        delete cleaned[spot];
        set({
          bankroll: s.bankroll + current,
          bets: cleaned,
          undoStack: [],
        });
      },

      clearAllBets: () => {
        const s = get();
        if (s.isRolling) return;
        // Spots whose chips are non-removable: spot-level locked OR the bet
        // itself is a locked contract bet. Everything else is refunded.
        let refund = 0;
        const remaining: BetMap = {};
        for (const [id, v] of Object.entries(s.bets) as Array<[BetSpotId, number]>) {
          if (isSpotLocked(id, s.phase, s.bets, s.lockedBets) || isBetLocked(id, s.lockedBets)) {
            remaining[id] = v;
          } else {
            refund += v ?? 0;
          }
        }
        set({
          bankroll: s.bankroll + refund,
          bets: remaining,
          undoStack: [],
        });
      },

      undoLastBet: () => {
        const s = get();
        if (s.isRolling) return;
        if (s.undoStack.length === 0) return;
        const last = s.undoStack[s.undoStack.length - 1];
        if (isSpotLocked(last.spot, s.phase, s.bets, s.lockedBets)) return;
        if (isBetLocked(last.spot, s.lockedBets)) return;
        const current = s.bets[last.spot] ?? 0;
        if (current < last.value) return; // sanity — bet was tampered with
        const next: BetMap = { ...s.bets };
        const newAmount = current - last.value;
        if (newAmount <= 0) delete next[last.spot];
        else next[last.spot] = newAmount;
        set({
          bankroll: s.bankroll + last.value,
          bets: next,
          undoStack: s.undoStack.slice(0, -1),
        });
      },

      repeatLastBets: () => {
        const s = get();
        if (s.isRolling) return;
        const last = s.lastRoundBets;
        if (!last) return;

        // Top-up rules (per spot):
        //   current >= last  → leave alone (player already raised the bet)
        //   current <  last  → add (last - current) so the spot returns to
        //                      the previous round's amount
        //   spot is locked   → skip (can't place there right now)
        // Spots present in `current bets` but not in `last` are untouched.
        const topUps: Array<{ spot: BetSpotId; addAmount: number }> = [];
        let totalCost = 0;
        for (const [spot, lastAmount] of Object.entries(last) as Array<[BetSpotId, number]>) {
          if (!lastAmount || lastAmount <= 0) continue;
          if (isSpotLocked(spot, s.phase, s.bets, s.lockedBets)) continue;
          if (isBetLocked(spot, s.lockedBets)) continue;
          // Come / Don't-Come odds bets only make sense when their parent
          // come / don't-come point is still on the table. After a 7-out,
          // the comePoints / dontComePoints have been wiped and the
          // ComeStrip that hosts the odds spot has unmounted — re-creating
          // an odds bet here would leave it orphaned (invisible on the
          // table, with no come-point ever travelling back to host it).
          // Skip those entries silently.
          const oddsMatch = /^(come|dont-come)-odds-(4|5|6|8|9|10)$/.exec(spot);
          if (oddsMatch) {
            const num = Number(oddsMatch[2]) as 4 | 5 | 6 | 8 | 9 | 10;
            const parentPoints = oddsMatch[1] === 'come' ? s.comePoints : s.dontComePoints;
            if (!((parentPoints[num] ?? 0) > 0)) continue;
          }
          const currentAmount = s.bets[spot] ?? 0;
          if (currentAmount >= lastAmount) continue;
          const addAmount = lastAmount - currentAmount;
          topUps.push({ spot, addAmount });
          totalCost += addAmount;
        }

        if (totalCost === 0) return; // nothing to do
        if (totalCost > s.bankroll) return; // not enough money — silently bail

        const newBets: BetMap = { ...s.bets };
        for (const { spot, addAmount } of topUps) {
          newBets[spot] = (newBets[spot] ?? 0) + addAmount;
        }
        set({
          bankroll: s.bankroll - totalCost,
          bets: newBets,
          // Bulk operation; the per-chip undo stack is no longer meaningful.
          undoStack: [],
        });
      },

      addMoney: (amount) => {
        if (amount <= 0) return;
        const s = get();
        const next = s.bankroll + amount;
        set({
          bankroll: next,
          cashHistory: [
            ...s.cashHistory,
            {
              id: uid(),
              timestamp: Date.now(),
              kind: 'add',
              amount,
              bankrollBefore: s.bankroll,
              bankrollAfter: next,
            },
          ],
        });
      },

      cashOut: () => {
        const s = get();
        const amount = s.bankroll;
        if (amount <= 0) return 0;
        set({
          bankroll: 0,
          cashHistory: [
            ...s.cashHistory,
            {
              id: uid(),
              timestamp: Date.now(),
              kind: 'cashout',
              amount,
              bankrollBefore: amount,
              bankrollAfter: 0,
            },
          ],
        });
        return amount;
      },

      roll: async () => {
        const s = get();
        if (s.isRolling) return;
        // Require: at least one bet on the table.
        const totalRisk = totalAtRisk(s);
        if (totalRisk === 0) return;

        set({ isRolling: true });

        // Dice animation duration before actually applying the result.
        await new Promise((r) => setTimeout(r, 700));

        const dice = rollDice();
        const before = get();
        const out = resolveRoll({
          phase: before.phase,
          point: before.point,
          atsHits: before.atsHits,
          bets: before.bets,
          comePoints: before.comePoints,
          dontComePoints: before.dontComePoints,
          roll: dice,
        });

        // Bankroll arithmetic may accumulate float-drift across many rolls;
        // re-floor to whole cents on every update so $1.40 stays $1.40.
        const bankrollAfter = floorToCents(before.bankroll + out.resolution.bankrollDelta);

        const entry: HistoryEntry = {
          id: uid(),
          timestamp: Date.now(),
          roll: out.resolution.roll,
          total: out.resolution.total,
          phaseBefore: before.phase,
          phaseAfter: out.resolution.phaseAfter,
          pointBefore: before.point,
          pointAfter: out.resolution.pointAfter,
          bankrollBefore: before.bankroll,
          bankrollAfter,
          bankrollDelta: out.resolution.bankrollDelta - sumStakes(before.bets) + sumStakes(out.betsAfter)
            // Net change as visible to user is: bankroll after - bankroll before.
            // bankrollDelta from engine already covers that.
            // The above adjustment cancels out; using engine's bankrollDelta directly is correct.
            // (Leaving the simpler form below.)
            ,
          sevenOut: out.resolution.sevenOut,
          results: out.resolution.results,
        };
        // Per-roll net P/L: sum of each bet's net (won → +winnings, lost →
        // −stake, else 0). This is what the player feels — "I lost $5 on
        // Field" — even though the stake was already deducted at placement
        // (so bankrollAfter - bankrollBefore would read 0 for that case).
        const netPL = out.resolution.results.reduce((sum, r) => sum + r.net, 0);
        entry.bankrollDelta = netPL;

        // Snapshot for repeat: capture the bets that were on the table this round,
        // before resolution removed/kept them. We use `before.bets`.
        const snapshot: BetMap = { ...before.bets };

        // Contract-bet locking rules. A bet becomes locked (non-removable,
        // non-modifiable) when:
        //   - puck transitions OFF→ON: pass-line and don't-pass bets lock
        //   - any roll resolves with an ATS bet still on the table (i.e. a
        //     non-7 — the bet has now seen a number, so it's locked)
        // After computing additions, prune any IDs whose underlying bet was
        // just resolved away by the engine. Also unlock pass-line/dont-pass
        // when the puck transitions ON→OFF (point hit or seven-out): even
        // though those bets stay up on a win, the round is over and the
        // remaining stake is now a fresh come-out wager the player can edit.
        const puckTurnedOn =
          before.phase === 'come-out' && out.resolution.phaseAfter === 'point';
        const puckTurnedOff =
          before.phase === 'point' && out.resolution.phaseAfter === 'come-out';
        const newlyLocked: BetSpotId[] = [];
        if (puckTurnedOn) {
          if ((before.bets['pass-line'] ?? 0) > 0) newlyLocked.push('pass-line');
          if ((before.bets['dont-pass'] ?? 0) > 0) newlyLocked.push('dont-pass');
        }
        for (const id of ['ats-small', 'ats-tall', 'ats-all'] as const) {
          if ((out.betsAfter[id] ?? 0) > 0) newlyLocked.push(id);
        }
        const carriedLocks = puckTurnedOff
          ? before.lockedBets.filter((id) => id !== 'pass-line' && id !== 'dont-pass')
          : before.lockedBets;
        const lockedBetsAfter = Array.from(
          new Set([...carriedLocks, ...newlyLocked]),
        ).filter((id) => (out.betsAfter[id] ?? 0) > 0);

        // ATS counter reset rule: the `atsHits` tracker represents progress
        // on the current ATS contract. Once no ATS bet remains locked (i.e.
        // the contract has ended — every ATS bet was resolved), the tracker
        // resets to empty so the next ATS wager starts a fresh contract.
        const anyAtsLocked = lockedBetsAfter.some((id) =>
          (ATS_SPOTS as ReadonlyArray<BetSpotId>).includes(id),
        );
        const atsHitsAfter: RollTotal[] = anyAtsLocked
          ? [...out.resolution.atsHitsAfter]
          : [];

        // Travelling come / dont-come bets: a standing result on the
        // come / dont-come banner with `pointNumber` set marks a banner
        // chip moving into a new come-point. Mark those numbers as
        // "pending" so the strip can hide its locked chip until the
        // travel animation finishes — otherwise the destination chip
        // pre-renders and races the flying chip.
        const pendingTravelsAfter: { come: PointNumber[]; dontCome: PointNumber[] } = {
          come: [],
          dontCome: [],
        };
        for (const r of out.resolution.results) {
          if (r.state !== 'standing' || r.pointNumber == null) continue;
          if (r.spot === 'come') pendingTravelsAfter.come.push(r.pointNumber);
          else if (r.spot === 'dont-come') pendingTravelsAfter.dontCome.push(r.pointNumber);
        }

        set({
          isRolling: false,
          lastRoll: dice,
          lastTotal: out.resolution.total,
          bets: out.betsAfter,
          comePoints: out.comePointsAfter,
          dontComePoints: out.dontComePointsAfter,
          phase: out.resolution.phaseAfter,
          point: out.resolution.pointAfter,
          atsHits: atsHitsAfter,
          bankroll: bankrollAfter,
          history: [entry, ...before.history].slice(0, 200),
          lastRoundBets: snapshot,
          lastRoundComePoints: { ...before.comePoints },
          lastRoundDontComePoints: { ...before.dontComePoints },
          // Per-chip undo stack only spans the current round — drop it.
          undoStack: [],
          lockedBets: lockedBetsAfter,
          pendingTravels: pendingTravelsAfter,
        });
      },

      clearPendingTravel: (kind, point) => {
        const s = get();
        const key = kind === 'come' ? 'come' : 'dontCome';
        const list = s.pendingTravels[key];
        if (!list.includes(point)) return;
        set({
          pendingTravels: {
            ...s.pendingTravels,
            [key]: list.filter((p) => p !== point),
          },
        });
      },

      reset: () => set({ ...initialState }),
    }),
    {
      name: 'craps-game-state-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        bankroll: s.bankroll,
        bets: s.bets,
        comePoints: s.comePoints,
        dontComePoints: s.dontComePoints,
        lastRoundBets: s.lastRoundBets,
        lastRoundComePoints: s.lastRoundComePoints,
        lastRoundDontComePoints: s.lastRoundDontComePoints,
        phase: s.phase,
        point: s.point,
        atsHits: s.atsHits,
        history: s.history,
        cashHistory: s.cashHistory,
        // Persist contract-bet locks so a locked pass-line stays locked after reload.
        lockedBets: s.lockedBets,
      }),
    },
  ),
);

function sumStakes(b: BetMap): number {
  let total = 0;
  for (const v of Object.values(b)) total += v ?? 0;
  return total;
}

