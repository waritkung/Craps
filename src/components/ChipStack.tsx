// Visual chip stack rendered on a bet spot. Decomposes the wagered amount into the
// largest available denominations and stacks them with a small vertical offset.

import { decomposeAmount, CHIP_STYLES, type ChipValue } from '../engine/chips';

interface ChipStackProps {
  amount: number;
  size?: number;
  /** Max chips to render before collapsing into a single chip with a count badge. */
  maxRender?: number;
}

export function ChipStack({ amount, size = 36, maxRender = 6 }: ChipStackProps) {
  if (amount <= 0) return null;
  const chips = decomposeAmount(amount);
  if (chips.length === 0) return null;

  // If too many chips, render the top-N largest unique denominations stacked, with the total below.
  const renderChips = chips.length > maxRender ? chips.slice(0, maxRender) : chips;

  return (
    <div className="relative inline-block" style={{ width: size, height: size + (renderChips.length - 1) * 6 }}>
      {renderChips
        .slice()
        .reverse()
        .map((v, i) => (
          <MiniChip
            key={i}
            value={v}
            size={size}
            offset={(renderChips.length - 1 - i) * 6}
          />
        ))}
      <div
        className="absolute left-1/2 -translate-x-1/2 -bottom-5 rounded-full bg-black/70 text-gold-400 text-[10px] font-display font-bold px-2 py-0.5 whitespace-nowrap shadow"
      >
        ${amount}
      </div>
    </div>
  );
}

interface MiniChipProps {
  value: ChipValue;
  size: number;
  offset: number;
}

function MiniChip({ value, size, offset }: MiniChipProps) {
  const style = CHIP_STYLES[value];
  return (
    <div
      className="absolute left-0 rounded-full shadow-chip"
      style={{
        width: size,
        height: size,
        bottom: offset,
        background: `radial-gradient(circle at 30% 30%, ${shade(style.body, 12)} 0%, ${style.body} 60%, ${shade(style.body, -18)} 100%)`,
        boxShadow: `0 ${1 + offset / 4}px 0 rgba(0,0,0,0.25), inset 0 0 0 2px ${shade(style.body, -25)}`,
      }}
    >
      {/* Center disc with value */}
      <div
        className="absolute inset-0 m-auto rounded-full flex items-center justify-center"
        style={{
          width: size * 0.6,
          height: size * 0.6,
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          background: `radial-gradient(circle at 30% 30%, ${shade(style.body, 8)}, ${style.body})`,
          color: style.text,
          fontSize: size * 0.28,
          fontWeight: 700,
          fontFamily: '"Cinzel", serif',
        }}
      >
        {value}
      </div>
    </div>
  );
}

function shade(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  let r = (num >> 16) + amt;
  let g = ((num >> 8) & 0x00ff) + amt;
  let b = (num & 0x0000ff) + amt;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
