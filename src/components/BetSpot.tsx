// Generic clickable bet spot. Renders a value badge for any current wager,
// shows a lock icon when the spot is locked (pass/don't pass/come/don't come
// during point phase), and is both a drag source (when bet present) and a
// drop target.

import { useGameStore, isSpotLocked, isBetLocked, isBetOff } from '../state/store';
import type { BetSpotId } from '../engine/types';
import { BetBadge } from './BetBadge';
import { motion } from 'framer-motion';
import { isOurDrag, readDragPayload, setDragPayload } from './dnd';
import { useEffect, useRef, useState } from 'react';
import { playChipSound } from '../sounds';

interface BetSpotProps {
  id: BetSpotId;
  /** Visible label rendered in the spot. */
  label?: string;
  /** Optional sub-label (e.g. payout odds). */
  sublabel?: string;
  className?: string;
  /** When true, an extra bold border is drawn (used for big odds spots like ATS). */
  emphasis?: boolean;
  /** Custom content children (overrides default label rendering). */
  children?: React.ReactNode;
  /** Optional payout label rendered in a corner. */
  payoutLabel?: string;
  /** Inline style overrides. */
  style?: React.CSSProperties;
  /** Render the bet value badge? Default true. */
  showStack?: boolean;
  /** Badge size — sm for slim cells, md default, lg for big spots. */
  badgeSize?: 'sm' | 'md' | 'lg';
  /**
   * Split-row layout: children (typically dice + payout text) render in the
   * LEFT half of the spot, and the chip badge (and lost-bet animation)
   * render centred in the RIGHT half. Used by hard ways and horn props
   * so the dice icons stay readable while there's a clear, dedicated drop
   * zone for chips.
   */
  splitLayout?: boolean;
}

export function BetSpot({
  id,
  label,
  sublabel,
  className = '',
  emphasis = false,
  children,
  payoutLabel,
  style,
  showStack = true,
  badgeSize = 'md',
  splitLayout = false,
}: BetSpotProps) {
  const amount = useGameStore((s) => s.bets[id] ?? 0);
  const phase = useGameStore((s) => s.phase);
  // Pass-line / Don't-pass / odds locks depend on the existence of the matching
  // flat bet, so we read those amounts directly to keep the lock state reactive.
  const passLineAmount = useGameStore((s) => s.bets['pass-line'] ?? 0);
  const dontPassAmount = useGameStore((s) => s.bets['dont-pass'] ?? 0);
  const lockedBets = useGameStore((s) => s.lockedBets);
  // For the lost-bet animation: subscribe to the latest history entry's id and
  // any 'lost' result for THIS spot. Both are tiny scalars (string / number),
  // so they don't cause noisy re-renders.
  const latestHistoryId = useGameStore((s) => s.history[0]?.id ?? null);
  const lastLostStakeForSpot = useGameStore((s) => {
    // For COME / DON'T-COME banners: only look at results for the bet that
    // sat on the banner itself, not at travelled come-point losses (those
    // also carry `spot: 'come'` / `'dont-come'` but with a `pointNumber`).
    // Otherwise a 7 in point phase — which RETURNS the come-spot stake (a
    // win) but also LOSES every come-point — would falsely trigger the
    // banner's lost-chip animation, since the come-point's lost result
    // appears first in the array.
    const isBannerSpot = id === 'come' || id === 'dont-come';
    const r = s.history[0]?.results.find(
      (r) => r.spot === id && (!isBannerSpot || r.pointNumber == null),
    );
    return r?.state === 'lost' ? r.stake : 0;
  });
  const placeChip = useGameStore((s) => s.placeChip);
  const placeSpecificChip = useGameStore((s) => s.placeSpecificChip);
  const moveBet = useGameStore((s) => s.moveBet);
  const removeBet = useGameStore((s) => s.removeBet);
  const isRolling = useGameStore((s) => s.isRolling);

  const locked = isSpotLocked(
    id,
    phase,
    {
      'pass-line': passLineAmount,
      'dont-pass': dontPassAmount,
      // Include this spot's own amount so the ATS family-lock can tell
      // whether the current spot has its own bet (a locked ATS spot with
      // chips on it shouldn't be dimmed — only empty siblings should be).
      [id]: amount,
    },
    lockedBets,
  );
  // Whether the bet currently on this spot is a frozen contract bet.
  const betLocked = isBetLocked(id, lockedBets);
  // Whether this bet is currently "off" — on the table but not resolving
  // this roll (place/buy on come-out, come/dc odds on come-out).
  const off = isBetOff(id, phase);
  const [isOver, setIsOver] = useState(false);

  // ---- Lost-bet animation ---------------------------------------------------
  // When a roll resolves with this spot's bet marked 'lost', float a ghost
  // chip up + fade out. We trigger only when:
  //   1. A new history entry just landed (history id changed), AND
  //   2. The bet's amount went from > 0 to 0 on this same render, AND
  //   3. That latest history entry has a 'lost' result for our spot.
  // This prevents the animation from firing on Clear / Undo / repeat (no
  // history change), and guarantees the previous stake is captured before it
  // disappears from the bet map.
  const [lostAnim, setLostAnim] = useState<{ id: string; amount: number } | null>(null);
  const prevAmountRef = useRef(amount);
  const lastSeenHistoryRef = useRef<string | null>(latestHistoryId);
  useEffect(() => {
    const newRoll = latestHistoryId !== lastSeenHistoryRef.current;
    if (
      newRoll &&
      prevAmountRef.current > 0 &&
      amount === 0 &&
      lastLostStakeForSpot > 0
    ) {
      setLostAnim({
        id: latestHistoryId ?? `${Date.now()}`,
        amount: lastLostStakeForSpot,
      });
    }
    prevAmountRef.current = amount;
    lastSeenHistoryRef.current = latestHistoryId;
  }, [amount, latestHistoryId, lastLostStakeForSpot]);

  const onClick = (e: React.MouseEvent) => {
    if (isRolling || locked) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      // shift/cmd/ctrl-click is the keyboard remove gesture; reject if locked.
      if (betLocked) return;
      removeBet(id);
    } else {
      if (placeChip(id)) playChipSound();
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isRolling || locked || betLocked) return;
    removeBet(id);
  };

  // ---- Drop target ----
  const onDragOver = (e: React.DragEvent) => {
    if (!isOurDrag(e) || locked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setIsOver(true);
  };
  const onDragLeave = () => setIsOver(false);
  const onDrop = (e: React.DragEvent) => {
    if (locked) return;
    e.preventDefault();
    setIsOver(false);
    const payload = readDragPayload(e);
    if (!payload) return;
    if (payload.kind === 'rack') {
      if (placeSpecificChip(id, payload.value)) playChipSound();
    } else if (payload.kind === 'bet') {
      if (payload.spot === id) return;
      moveBet(payload.spot, id);
      playChipSound();
    }
  };

  // ---- Drag source ----
  const onDragStart = (e: React.DragEvent) => {
    if (amount <= 0 || isRolling || locked || betLocked) {
      e.preventDefault();
      return;
    }
    setDragPayload(e, { kind: 'bet', spot: id });
  };
  const onDragEnd = (e: React.DragEvent) => {
    if (locked || betLocked) return;
    if (e.dataTransfer.dropEffect === 'none') {
      removeBet(id);
    }
  };

  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      data-spot-id={id}
      data-split-layout={splitLayout ? 'true' : undefined}
      className={[
        'bet-spot',
        'relative flex flex-col items-center justify-center px-2 py-2 text-center',
        'border-[3px] border-solid border-gold-500/70',
        'text-gold-400 font-display tracking-wider uppercase',
        emphasis ? 'ring-1 ring-gold-400/50' : '',
        amount > 0 ? 'active' : '',
        isOver ? 'is-over' : '',
        locked ? 'locked' : '',
        className,
      ].join(' ')}
      style={style}
    >
      {splitLayout ? (
        // Children (dice + payout text) live in the LEFT half. The right
        // half is a clear chip drop-zone — anywhere on the cell still
        // accepts clicks/drags via the parent BetSpot, but visually the
        // chip and decorations stay separated.
        <div className="absolute left-0 top-0 bottom-0 w-1/2 flex flex-col items-center justify-center px-2 py-2 text-center pointer-events-none">
          {children}
        </div>
      ) : (
        children ?? (
          <>
            {label && <span className="text-[11px] sm:text-xs leading-tight font-bold drop-shadow">{label}</span>}
            {sublabel && <span className="text-[9px] sm:text-[10px] text-gold-400/80 mt-0.5">{sublabel}</span>}
          </>
        )
      )}
      {payoutLabel && (
        <span className="absolute top-0.5 right-1 text-[8px] text-gold-400/80 font-body">
          {payoutLabel}
        </span>
      )}
      {/* Bet badge — centred across the whole spot by default; centred in
          the right half when splitLayout is on. */}
      {showStack && amount > 0 && (
        <div
          className={
            splitLayout
              ? 'absolute right-0 top-0 bottom-0 w-1/2 flex items-center justify-center pointer-events-none'
              : 'absolute inset-0 flex items-center justify-center pointer-events-none'
          }
        >
          <div
            draggable={!isRolling && !locked && !betLocked}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            // `inline-flex` so the wrapper's height matches the chip exactly
            // (40px). A plain `block` wrapper around the inline-block chip
            // gets a line-box taller than the chip due to baseline metrics,
            // which lets the chip drift slightly below the wrapper's centre
            // — and so below other chips placed in flex-row siblings.
            className="pointer-events-auto inline-flex items-center justify-center"
            style={{ cursor: isRolling || locked || betLocked ? 'not-allowed' : 'grab' }}
            aria-label={`${id} bet of $${amount}${betLocked ? ' (locked)' : ''}`}
          >
            <BetBadge amount={amount} size={badgeSize} locked={betLocked} off={off} />
          </div>
        </div>
      )}
      {/* Lost-bet animation: ghost chip floats up and fades out. Keyed on the
          history entry id so a fresh roll restarts the animation cleanly. */}
      {lostAnim && (
        <motion.div
          key={lostAnim.id}
          initial={{ opacity: 1, y: 0 }}
          animate={{ opacity: 0, y: -42 }}
          transition={{ duration: 1.0, ease: 'easeOut' }}
          onAnimationComplete={() => setLostAnim(null)}
          className={
            splitLayout
              ? 'absolute right-0 top-0 bottom-0 w-1/2 flex items-center justify-center pointer-events-none z-30'
              : 'absolute inset-0 flex items-center justify-center pointer-events-none z-30'
          }
          aria-hidden
        >
          <BetBadge amount={lostAnim.amount} size={badgeSize} />
        </motion.div>
      )}
    </motion.div>
  );
}

