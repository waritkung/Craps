// Core domain types for the craps game.
// All bet spots, phases, payouts, and history entries are defined here.

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;
export type Roll = readonly [DieFace, DieFace];

/** Total of a roll (2..12). */
export type RollTotal = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** A point number — the 6 box numbers. */
export type PointNumber = 4 | 5 | 6 | 8 | 9 | 10;

export const POINT_NUMBERS: readonly PointNumber[] = [4, 5, 6, 8, 9, 10] as const;
export const ATS_SMALL: readonly RollTotal[] = [2, 3, 4, 5, 6] as const;
export const ATS_TALL: readonly RollTotal[] = [8, 9, 10, 11, 12] as const;

/** Phase of the round. Come-out: shooter has not established a point yet. Point: a point is set. */
export type GamePhase = 'come-out' | 'point';

/**
 * Every clickable bet spot on the table is identified by a stable string id.
 * This list is the source of truth for what the player can bet on.
 */
export type BetSpotId =
  // Line bets
  | 'pass-line'
  | 'dont-pass'
  | 'pass-odds'
  | 'dont-pass-odds'
  // Come / Don't Come (the unestablished spot, before a point lands)
  | 'come'
  | 'dont-come'
  // Come odds — keyed by the come-point number
  | 'come-odds-4'
  | 'come-odds-5'
  | 'come-odds-6'
  | 'come-odds-8'
  | 'come-odds-9'
  | 'come-odds-10'
  | 'dont-come-odds-4'
  | 'dont-come-odds-5'
  | 'dont-come-odds-6'
  | 'dont-come-odds-8'
  | 'dont-come-odds-9'
  | 'dont-come-odds-10'
  // Place bets
  | 'place-4'
  | 'place-5'
  | 'place-6'
  | 'place-8'
  | 'place-9'
  | 'place-10'
  // Buy bets — pay true odds (no commission in this sim)
  | 'buy-4'
  | 'buy-5'
  | 'buy-6'
  | 'buy-8'
  | 'buy-9'
  | 'buy-10'
  // Lay bets — wager 7 hits before the number; pay reverse true odds
  | 'lay-4'
  | 'lay-5'
  | 'lay-6'
  | 'lay-8'
  | 'lay-9'
  | 'lay-10'
  // Field
  | 'field'
  // Hard ways
  | 'hard-4'
  | 'hard-6'
  | 'hard-8'
  | 'hard-10'
  // Proposition (one-roll)
  | 'any-7'
  | 'any-craps'
  | 'prop-2'
  | 'prop-3'
  | 'prop-11'
  | 'prop-12'
  // 'eleven' is the E-circle shortcut. Same payout as prop-11 but its own
  // independent stake — placing on E does not co-mingle with the horn-row
  // [⚄][⚅] prop-11 cell.
  | 'eleven'
  | 'horn'
  | 'cne'
  // ATS bonus
  | 'ats-small'
  | 'ats-tall'
  | 'ats-all';

/** Map of bet spot -> wagered amount (only positive amounts present). */
export type BetMap = Partial<Record<BetSpotId, number>>;

/** Outcome of a single bet after a roll resolves. */
export interface BetResult {
  spot: BetSpotId;
  /** Amount the bet was placed for (the "stake"). */
  stake: number;
  /** Net amount returned to bankroll (stake + winnings if won, 0 if lost, stake if push). */
  returned: number;
  /** Net change relative to the stake (won - lost). returned - stake for resolved bets. */
  net: number;
  /** Final state of the bet after this roll. */
  state: 'won' | 'lost' | 'push' | 'standing';
  /**
   * For `come` / `dont-come` results that resolve a *travelled* stake (i.e.
   * a come-point or don't-come-point bet that won/lost), this is the point
   * number the wager was sitting on. Lets the UI animate to/from the
   * specific place-N cell where the come/DC chip is displayed, rather than
   * the COME / DON'T-COME banner where the result's `spot` field points.
   * Undefined for all other results.
   */
  pointNumber?: PointNumber;
}

/** Full result of resolving all bets for one roll. */
export interface RollResolution {
  roll: Roll;
  total: RollTotal;
  results: BetResult[];
  /** Net delta to bankroll across all bets resolved this roll. */
  bankrollDelta: number;
  /** Phase transition that happened on this roll. */
  phaseAfter: GamePhase;
  pointAfter: PointNumber | null;
  /** Whether the shooter sevens-out (loses the dice). */
  sevenOut: boolean;
  /** New ATS state after this roll. */
  atsHitsAfter: ReadonlyArray<RollTotal>;
}

/** A history entry — one resolved roll. */
export interface HistoryEntry {
  id: string;
  timestamp: number;
  roll: Roll;
  total: RollTotal;
  phaseBefore: GamePhase;
  phaseAfter: GamePhase;
  pointBefore: PointNumber | null;
  pointAfter: PointNumber | null;
  bankrollBefore: number;
  bankrollAfter: number;
  bankrollDelta: number;
  sevenOut: boolean;
  results: BetResult[];
}

/** Cash transaction history (add money, cash out). */
export interface CashEntry {
  id: string;
  timestamp: number;
  kind: 'add' | 'cashout';
  amount: number;
  bankrollBefore: number;
  bankrollAfter: number;
}
