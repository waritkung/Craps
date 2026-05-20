// The 9 chip denominations available, plus visual styling for each.

export type ChipValue = 1 | 2 | 3 | 5 | 10 | 25 | 50 | 100;

export const CHIP_VALUES: readonly ChipValue[] = [1, 2, 3, 5, 10, 25, 50, 100] as const;

export interface ChipStyle {
  /** Hex color for the chip body. */
  body: string;
  /** Hex color for the rim accents. */
  rim: string;
  /** Hex color for the text. */
  text: string;
}

/**
 * Chip color brackets — every chip on the table (rack denomination or accumulated
 * bet amount) is colored by which bracket its dollar value falls into. The rack
 * denominations all happen to live in their own bracket, so the rack stays
 * visually consistent with bets placed on the felt.
 *
 *   $1       → white
 *   $2       → dark blue
 *   $3–$4    → yellow
 *   $5–$9    → red
 *   $10–$24  → orange
 *   $25–$49  → green
 *   $50–$99  → blue
 *   $100–$499→ black (with gold accents)
 *   $500+    → purple
 */
const COLOR_BRACKETS: ReadonlyArray<{ min: number; max: number; style: ChipStyle }> = [
  { min: 1, max: 1, style: { body: '#f5f5f0', rim: '#1a1a1a', text: '#1a1a1a' } },        // white
  { min: 2, max: 2, style: { body: '#1e3a8a', rim: '#f5f5f0', text: '#f5f5f0' } },        // dark blue
  { min: 3, max: 4, style: { body: '#f1c40f', rim: '#1a1a1a', text: '#1a1a1a' } },        // yellow
  { min: 5, max: 9, style: { body: '#c0392b', rim: '#f5f5f0', text: '#f5f5f0' } },        // red
  { min: 10, max: 24, style: { body: '#e67e22', rim: '#f5f5f0', text: '#f5f5f0' } },      // orange
  { min: 25, max: 49, style: { body: '#1f8a4c', rim: '#f5f5f0', text: '#f5f5f0' } },      // green
  { min: 50, max: 99, style: { body: '#2c3e9c', rim: '#f5f5f0', text: '#f5f5f0' } },      // blue
  { min: 100, max: 499, style: { body: '#1a1a1a', rim: '#e6b94a', text: '#e6b94a' } },    // black + gold
  { min: 500, max: Infinity, style: { body: '#6a1b9a', rim: '#f5f5f0', text: '#f5f5f0' } }, // purple
];

/** Style for any chip amount. Falls back to the lowest bracket for sub-$1 values.
 * Brackets are defined on whole-dollar integers, but with cent-precision payouts
 * a wager can be e.g. $9.75 — which would fall through the gap between the
 * $5–$9 and $10–$24 brackets. Floor to the nearest dollar before bracketing
 * so $9.75 sits in the $9 (red) bracket rather than defaulting to white.
 */
export function chipStyleForAmount(amount: number): ChipStyle {
  const dollars = Math.floor(amount);
  for (const b of COLOR_BRACKETS) {
    if (dollars >= b.min && dollars <= b.max) return b.style;
  }
  return COLOR_BRACKETS[0].style;
}

/** Pre-computed styles for the 8 rack denominations (each in its own bracket). */
export const CHIP_STYLES: Record<ChipValue, ChipStyle> = {
  1: chipStyleForAmount(1),
  2: chipStyleForAmount(2),
  3: chipStyleForAmount(3),
  5: chipStyleForAmount(5),
  10: chipStyleForAmount(10),
  25: chipStyleForAmount(25),
  50: chipStyleForAmount(50),
  100: chipStyleForAmount(100),
};

/**
 * Greedy decomposition of an amount into the largest available chip denominations.
 * Used to render a chip-stack visualization for any wagered amount.
 */
export function decomposeAmount(amount: number): ChipValue[] {
  const out: ChipValue[] = [];
  let remaining = Math.max(0, Math.floor(amount));
  for (let i = CHIP_VALUES.length - 1; i >= 0; i--) {
    const v = CHIP_VALUES[i];
    while (remaining >= v) {
      out.push(v);
      remaining -= v;
    }
  }
  return out;
}
