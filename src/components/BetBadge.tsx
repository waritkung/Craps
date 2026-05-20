// BetBadge — the visual element that represents a wager on a bet spot.
// Renders a real `<Chip>` whose body color is derived from the total bet
// amount via `chipStyleForAmount` (e.g. $30 on Field shows a green chip
// labelled "30"). When `locked` is true a small lock glyph overlays the
// chip, indicating it's a contract bet that cannot be removed.

import { Chip } from './Chip';

interface BetBadgeProps {
  amount: number;
  /**
   * Vestigial size hint kept for API compatibility — every chip on the table
   * renders at `CHIP_DIAMETER` regardless so the table reads consistently
   * (a chip on a tight LAY/PLACE cell looks the same as one on a big banner).
   */
  size?: 'sm' | 'md' | 'lg';
  /** When true, render a lock-icon overlay on the chip. */
  locked?: boolean;
  /** When true, render an "OFF" badge and dim the chip body. */
  off?: boolean;
}

/** Fixed chip diameter used everywhere on the felt and rack. */
const CHIP_DIAMETER = 40;

export function BetBadge({ amount, locked = false, off = false }: BetBadgeProps) {
  if (amount <= 0) return null;
  return <Chip value={amount} size={CHIP_DIAMETER} locked={locked} off={off} />;
}
