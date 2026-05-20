// Payout odds for each bet type. All payouts are "to:1" multipliers on the stake.
// (Returned amount on win = stake + stake * multiplier.)
// Place / Buy / Lay payouts depend on the number, so they're in their own maps.

import type { BetSpotId, PointNumber } from './types';

/** Standard place bet odds (to:1). House odds. */
export const PLACE_PAYOUT: Record<PointNumber, [num: number, den: number]> = {
  4: [9, 5],   // 9:5
  5: [7, 5],   // 7:5
  6: [7, 6],   // 7:6
  8: [7, 6],   // 7:6
  9: [7, 5],   // 7:5
  10: [9, 5],  // 9:5
};

/** Buy bet — pays at TRUE odds (better than place). No commission charged in this sim. */
export const BUY_PAYOUT: Record<PointNumber, [num: number, den: number]> = {
  4: [2, 1],
  5: [3, 2],
  6: [6, 5],
  8: [6, 5],
  9: [3, 2],
  10: [2, 1],
};

/** Lay bet — wins on 7 before the number. Pays REVERSE true odds. */
export const LAY_PAYOUT: Record<PointNumber, [num: number, den: number]> = {
  4: [1, 2],
  5: [2, 3],
  6: [5, 6],
  8: [5, 6],
  9: [2, 3],
  10: [1, 2],
};

/**
 * Commission charged by the house on Buy / Lay wins, as a fraction of the
 * original stake. 5% (a.k.a. "5% vig") is the standard rate. Charged only on
 * winning bets — in this sim we deduct it directly from the gross winnings.
 */
export const COMMISSION_RATE = 0.05;

/** True odds on Pass Line / Come odds (to:1). */
export const PASS_ODDS_PAYOUT: Record<PointNumber, [num: number, den: number]> = {
  4: [2, 1],
  5: [3, 2],
  6: [6, 5],
  8: [6, 5],
  9: [3, 2],
  10: [2, 1],
};

/** True odds on Don't Pass / Don't Come odds — laid against the point (to:1). */
export const DONT_PASS_ODDS_PAYOUT: Record<PointNumber, [num: number, den: number]> = {
  4: [1, 2],
  5: [2, 3],
  6: [5, 6],
  8: [5, 6],
  9: [2, 3],
  10: [1, 2],
};

/** Hard ways payouts. */
export const HARD_WAY_PAYOUT: Record<4 | 6 | 8 | 10, number> = {
  4: 7,   // 7:1
  6: 9,   // 9:1
  8: 9,   // 9:1
  10: 7,  // 7:1
};

/** One-roll proposition bets. */
export const PROP_PAYOUTS: Record<
  'any-7' | 'any-craps' | 'prop-2' | 'prop-3' | 'prop-11' | 'prop-12' | 'eleven',
  number
> = {
  'any-7': 4,        // 4:1
  'any-craps': 7,    // 7:1
  'prop-2': 30,      // 30:1
  'prop-3': 15,      // 15:1
  'prop-11': 15,     // 15:1
  'prop-12': 30,     // 30:1
  'eleven': 15,      // 15:1 — same as prop-11; just a separate spot for the E shortcut.
};

/**
 * Horn — one-roll bet on 2/3/11/12 as a single combo. Modeled as a 4-way split:
 *   stake/4 on each of {2, 3, 11, 12}; the matching quarter wins at its prop odds,
 *   the other three lose. Net payouts (returned multipliers, including the winning
 *   quarter's stake but not the losing quarters):
 *     2 hits  -> stake * 31/4 returned (net 27/4 ≈ 6.75x)
 *     12 hits -> stake * 31/4 returned (net 27/4)
 *     3 hits  -> stake * 16/4 = 4x   returned (net 3x)
 *     11 hits -> stake * 16/4 = 4x   returned (net 3x)
 *
 * For implementation we expose the NET multiplier (winnings beyond stake).
 */
export const HORN_NET_MULT: Record<2 | 3 | 11 | 12, number> = {
  2: 27 / 4,    // 6.75
  12: 27 / 4,   // 6.75
  3: 3,
  11: 3,
};

/**
 * C&E (Craps & Eleven) — one-roll bet split half on Any Craps (7:1) and half on
 * Eleven (15:1). Net multiplier on the FULL stake:
 *   2 / 3 / 12  -> net 3:1   (lose 11 half, craps half pays 7:1 → net = (S/2)*7 - S/2 = 3S)
 *   11          -> net 7:1   (lose craps half, 11 half pays 15:1 → net = (S/2)*15 - S/2 = 7S)
 *   else        -> lose stake
 */
export const CNE_NET_MULT: Record<2 | 3 | 11 | 12, number> = {
  2: 3,
  3: 3,
  12: 3,
  11: 7,
};

/**
 * Floor a dollar amount to whole cents (two decimal places). Used for every
 * payout calculation so $1 on Place-5 (true odds 7:5) returns exactly $1.40
 * winnings — never $1 (integer truncation) and never $1.4000000001 (float drift).
 */
export function floorToCents(amount: number): number {
  return Math.floor(amount * 100) / 100;
}

/** Field bet payouts — most numbers 1:1, with bonuses on 2 and 12. */
export const FIELD_PAYOUT_2 = 2; // 2:1
export const FIELD_PAYOUT_12 = 3; // 3:1
export const FIELD_PAYOUT_OTHER = 1; // 1:1 for 3, 4, 9, 10, 11

/** ATS bonus bet payouts — updated per spec. */
export const ATS_PAYOUT = {
  small: 34,  // 34:1
  tall: 34,   // 34:1
  all: 174,   // 174:1
};

/**
 * Compute the gross win amount (winnings, not including stake) for a winning bet.
 * Returns a non-negative integer rounded to nearest dollar (floor).
 */
export function computeWinnings(
  spot: BetSpotId,
  stake: number,
  context: { point: PointNumber | null; comePoint: PointNumber | null },
): number {
  switch (spot) {
    case 'pass-line':
    case 'dont-pass':
    case 'come':
    case 'dont-come':
    case 'field':
      return stake;

    case 'pass-odds':
    case 'come-odds-4':
    case 'come-odds-5':
    case 'come-odds-6':
    case 'come-odds-8':
    case 'come-odds-9':
    case 'come-odds-10': {
      const num = spot === 'pass-odds' ? context.point : Number(spot.split('-').pop());
      if (!num) return 0;
      const [n, d] = PASS_ODDS_PAYOUT[num as PointNumber];
      return floorToCents((stake * n) / d);
    }

    case 'dont-pass-odds':
    case 'dont-come-odds-4':
    case 'dont-come-odds-5':
    case 'dont-come-odds-6':
    case 'dont-come-odds-8':
    case 'dont-come-odds-9':
    case 'dont-come-odds-10': {
      const num = spot === 'dont-pass-odds' ? context.point : Number(spot.split('-').pop());
      if (!num) return 0;
      const [n, d] = DONT_PASS_ODDS_PAYOUT[num as PointNumber];
      return floorToCents((stake * n) / d);
    }

    case 'place-4':
    case 'place-5':
    case 'place-6':
    case 'place-8':
    case 'place-9':
    case 'place-10': {
      const num = Number(spot.split('-')[1]) as PointNumber;
      const [n, d] = PLACE_PAYOUT[num];
      return floorToCents((stake * n) / d);
    }

    // Buy: 5% commission on the original stake. e.g. $10 Buy 10 grosses
    // $20 (2:1 true odds) → minus $0.50 commission = $19.50 net winnings.
    case 'buy-4':
    case 'buy-5':
    case 'buy-6':
    case 'buy-8':
    case 'buy-9':
    case 'buy-10': {
      const num = Number(spot.split('-')[1]) as PointNumber;
      const [n, d] = BUY_PAYOUT[num];
      return floorToCents((stake * n) / d - stake * COMMISSION_RATE);
    }

    // Lay: 5% commission on the WIN amount (since the lay stake is larger
    // than the win, charging on the stake would be punitive). e.g. $20 Lay 4
    // grosses $10 (1:2 true odds) → minus $0.50 commission = $9.50 net.
    case 'lay-4':
    case 'lay-5':
    case 'lay-6':
    case 'lay-8':
    case 'lay-9':
    case 'lay-10': {
      const num = Number(spot.split('-')[1]) as PointNumber;
      const [n, d] = LAY_PAYOUT[num];
      const grossWin = (stake * n) / d;
      return floorToCents(grossWin - grossWin * COMMISSION_RATE);
    }

    case 'hard-4':
    case 'hard-6':
    case 'hard-8':
    case 'hard-10': {
      const num = Number(spot.split('-')[1]) as 4 | 6 | 8 | 10;
      return stake * HARD_WAY_PAYOUT[num];
    }

    case 'any-7':
    case 'any-craps':
    case 'prop-2':
    case 'prop-3':
    case 'prop-11':
    case 'prop-12':
    case 'eleven':
      return stake * PROP_PAYOUTS[spot];

    case 'horn':
      // Caller resolves this with the specific roll; not invoked here directly.
      return 0;

    case 'ats-small':
      return stake * ATS_PAYOUT.small;
    case 'ats-tall':
      return stake * ATS_PAYOUT.tall;
    case 'ats-all':
      return stake * ATS_PAYOUT.all;
  }
}
