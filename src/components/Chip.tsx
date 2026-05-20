// A single physical chip — visual only. Used in the rack and on bet spots
// (where the dollar amount is shown directly on the chip face). The body
// color is determined by the dollar amount via `chipStyleForAmount`.

import { chipStyleForAmount } from '../engine/chips';

interface ChipProps {
  /** Dollar amount the chip represents. Color is derived from this value. */
  value: number;
  size?: number;
  /** Whether this chip is the currently-selected one in the rack. */
  selected?: boolean;
  /** Whether this chip should pulse (call attention). */
  pulse?: boolean;
  /** When true, render a small lock glyph in the corner. */
  locked?: boolean;
  /**
   * When true, render a clear "OFF" badge on the chip and dim its body —
   * signalling the bet is on the table but not active this roll (e.g.
   * place/buy on come-out, come/dc odds on come-out).
   */
  off?: boolean;
}

export function Chip({
  value,
  size = 56,
  selected = false,
  pulse = false,
  locked = false,
  off = false,
}: ChipProps) {
  const style = chipStyleForAmount(value);
  const dashCount = 8;
  const dashes = Array.from({ length: dashCount }, (_, i) => i);

  // The chip is split into an outer wrapper (positioning + transforms) and
  // an inner "body" element. Dimming for the off-state is applied to the
  // body via `opacity`, NOT to the wrapper — that way the OFF/lock badges
  // (rendered as siblings of the body) stay fully opaque and readable.
  return (
    <div
      className={[
        'relative inline-block select-none',
        selected ? '-translate-y-1' : '',
        pulse ? 'animate-pulse' : '',
        'transition-transform duration-150',
      ].join(' ')}
      style={{ width: size, height: size }}
    >
      <div
        className={[
          'absolute inset-0 inline-flex items-center justify-center rounded-full',
          'shadow-chip',
          selected ? 'ring-4 ring-gold-400/80' : '',
        ].join(' ')}
        style={{
          background: `radial-gradient(circle at 30% 30%, ${lighten(style.body, 12)} 0%, ${style.body} 50%, ${darken(style.body, 18)} 100%)`,
          color: style.text,
          opacity: off ? 0.45 : 1,
        }}
      >
        {/* Outer rim dashes */}
        {dashes.map((i) => {
          const angle = (360 / dashCount) * i;
          return (
            <div
              key={i}
              className="absolute rounded-sm"
              style={{
                width: size * 0.18,
                height: size * 0.1,
                background: style.rim,
                top: '50%',
                left: '50%',
                transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-${size * 0.42}px)`,
              }}
            />
          );
        })}
        {/* Inner disk */}
        <div
          className="absolute rounded-full"
          style={{
            width: size * 0.65,
            height: size * 0.65,
            background: `radial-gradient(circle at 30% 30%, ${lighten(style.body, 8)}, ${style.body})`,
            boxShadow: `inset 0 0 0 2px ${darken(style.body, 18)}`,
          }}
        />
        {/* Value */}
        <span
          className="relative font-display font-bold leading-none"
          style={{ fontSize: size * 0.32 }}
        >
          {value}
        </span>
      </div>
      {/* OFF badge — bet on table but not resolving this roll. Placed in
          the upper-LEFT so it doesn't collide with the lock badge in the
          upper-right (a bet can in principle be both off AND locked). */}
      {off && (
        <span
          className="absolute font-display font-bold flex items-center justify-center select-none"
          style={{
            top: -size * 0.18,
            left: -size * 0.18,
            paddingTop: size * 0.05,
            paddingBottom: size * 0.05,
            paddingLeft: size * 0.12,
            paddingRight: size * 0.12,
            borderRadius: size * 0.18,
            background: '#1a1a1a',
            color: '#f6d36b',
            border: `2px solid ${style.rim}`,
            fontSize: size * 0.28,
            lineHeight: 1,
            letterSpacing: '0.05em',
            boxShadow: '0 1px 3px rgba(0,0,0,0.55)',
          }}
          aria-label="off"
        >
          OFF
        </span>
      )}
      {/* Lock glyph for contract bets */}
      {locked && (
        <span
          className="absolute rounded-full flex items-center justify-center"
          style={{
            top: -size * 0.08,
            right: -size * 0.08,
            width: size * 0.42,
            height: size * 0.42,
            background: '#1a1a1a',
            color: '#f6d36b',
            border: `2px solid ${style.rim}`,
            boxShadow: '0 1px 3px rgba(0,0,0,0.55)',
          }}
          aria-label="locked"
        >
          <svg viewBox="0 0 24 24" width={size * 0.26} height={size * 0.26} fill="none">
            <path d="M7 10V7a5 5 0 0 1 10 0v3" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <rect x="5" y="10" width="14" height="10" rx="2" fill="currentColor" />
            <circle cx="12" cy="15" r="1.6" fill="#1a1a1a" />
          </svg>
        </span>
      )}
    </div>
  );
}

// Tiny color helpers — operate on hex strings.
function lighten(hex: string, percent: number): string {
  return shade(hex, percent);
}
function darken(hex: string, percent: number): string {
  return shade(hex, -percent);
}
function shade(hex: string, percent: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const amt = Math.round(2.55 * percent);
  let r = (num >> 16) + amt;
  let g = ((num >> 8) & 0x00ff) + amt;
  let b = (num & 0x0000ff) + amt;
  r = clamp(r); g = clamp(g); b = clamp(b);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
function clamp(n: number): number {
  return Math.max(0, Math.min(255, n));
}
