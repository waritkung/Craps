// Win animation overlay.
//
// When a roll resolves with one or more winning bets, animate a chip per win:
//   1. Chip fades in at the DEALER position (top-middle of the game)
//   2. Travels to the winning bet spot's centre
//   3. Pauses briefly so the player sees the payout
//   4. Travels to the PLAYER position (bottom-middle), fading out — as if
//      the chips are being raked from the table to the player's stack.
//
// Each animation is keyed off the latest history entry's id so a fresh roll
// produces fresh animations rather than restarting the previous ones. Spot
// positions are resolved by querying for `[data-spot-id="..."]` (every
// `<BetSpot>` carries that attribute) at the moment the effect fires.

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { useGameStore } from '../state/store';
import { BetBadge } from './BetBadge';
import type { BetResult, PointNumber } from '../engine/types';

const GAME_WIDTH = 1300;
const GAME_HEIGHT = 800;
// Dealer = top-middle of the game; Player = bottom-middle.
const DEALER_X = GAME_WIDTH / 2;
const DEALER_Y = 40;
const PLAYER_X = GAME_WIDTH / 2;
const PLAYER_Y = GAME_HEIGHT - 50;
// Chip size = 40px (CHIP_DIAMETER in BetBadge); we offset by half so motion
// `x`/`y` describe the chip's *centre*.
const CHIP_HALF = 20;
// Distance the win chip lands to the right of the bet's centre, so it sits
// "next to" the placed bet rather than on top of it.
const NEXT_TO_OFFSET = 28;

interface WinAnim {
  id: string;
  amount: number;
  /**
   * Where the chip stops relative to the bet — depends on `kind`:
   *   - `'win'`    chips pause at the dealer-delivered position (next to
   *                 the placed chip on the table).
   *   - `'return'` chips depart from the player's actual placed-chip
   *                 position.
   */
  pivotX: number;
  pivotY: number;
  /**
   * `kind` distinguishes the chip flights for a winning / losing bet:
   *  - `'win'`    — winnings delivered by the dealer: starts at the
   *                 dealer, lands at `(pivotX, pivotY)`, then proceeds
   *                 to the player (3-leg path).
   *  - `'return'` — original stake returning to the player (non-stays-up
   *                 wins and off-bet pushes). Starts at `(pivotX,
   *                 pivotY)`, flies straight to the player.
   *  - `'lost'`   — bet lost on this roll: a ghost chip at `(pivotX,
   *                 pivotY)` floats up and fades out. Used for come /
   *                 don't-come point bets and their odds, which sit
   *                 inside a `<ComeStrip>` that unmounts on resolution
   *                 — so `<BetSpot>`'s own ghost animation can't fire.
   *  - `'travel'` — come / don't-come bet moving from the banner to a
   *                 newly-established come-point. The chip flies from
   *                 the banner (`originX/originY`) to its new home at
   *                 `(pivotX, pivotY)`.
   */
  kind: 'win' | 'return' | 'lost' | 'travel';
  /** Origin point for `travel` chips (the COME / DON'T-COME banner). */
  originX?: number;
  originY?: number;
  /** For `travel` chips: which strip's pending entry to clear when the
   *  animation finishes. */
  travelKind?: 'come' | 'dont-come';
  travelPoint?: PointNumber;
}

export function WinAnimationOverlay() {
  const history = useGameStore((s) => s.history);
  const latestId = history[0]?.id ?? null;
  const [animations, setAnimations] = useState<WinAnim[]>([]);
  const lastSeenIdRef = useRef<string | null>(latestId);

  useEffect(() => {
    if (latestId === lastSeenIdRef.current) return;
    const previous = lastSeenIdRef.current;
    lastSeenIdRef.current = latestId;
    // First effect run after a reload — don't re-fire animations for
    // history that came back from persistence.
    if (previous === null) return;

    const latest = history[0];
    if (!latest) return;

    const gameRoot = document.querySelector('[data-game-root]') as HTMLElement | null;
    if (!gameRoot) return;
    const gameRect = gameRoot.getBoundingClientRect();

    const fresh: WinAnim[] = [];
    for (const r of latest.results) {
      // Come / Don't-Come bet TRAVELLING to a freshly-established
      // come-point: a `state: 'standing'` result with `pointNumber` set
      // and `returned === 0` flags the banner chip moving into the
      // place-N cell's strip. Fly the chip from the banner to the new
      // home.
      if (
        r.state === 'standing' &&
        r.pointNumber != null &&
        (r.spot === 'come' || r.spot === 'dont-come')
      ) {
        const target = locateResultTarget(r, gameRect);
        const origin = locateBannerOrigin(r.spot, gameRect);
        if (!target || !origin) continue;
        fresh.push({
          id: `${latest.id}-${r.spot}-travel-${fresh.length}`,
          amount: r.stake,
          pivotX: target.returnX,
          pivotY: target.returnY,
          originX: origin.x,
          originY: origin.y,
          kind: 'travel',
          travelKind: r.spot,
          travelPoint: r.pointNumber,
        });
        continue;
      }
      // Off-bets that were returned to the player on this roll (e.g. come
      // odds resolved during come-out): emit only a return chip — there's
      // no dealer payout to deliver. `recordStaysUp`-style pushes (where
      // a bet ties and stays on the table, e.g. don't-pass on a 12) have
      // `returned === 0` and won't reach here.
      if (r.state === 'push' && r.returned > 0) {
        const target = locateResultTarget(r, gameRect);
        if (!target) continue;
        fresh.push({
          id: `${latest.id}-${r.spot}-return-${fresh.length}`,
          amount: r.returned,
          pivotX: target.returnX,
          pivotY: target.returnY,
          kind: 'return',
        });
        continue;
      }
      // Lost bets whose UI host element (the <ComeStrip>) unmounts on
      // resolution — there's no surviving <BetSpot> to fire its built-in
      // ghost animation, so render the float-up-and-fade ghost here.
      // Covers come / don't-come point bets (results carry `pointNumber`)
      // and come-odds / don't-come-odds.
      if (r.state === 'lost' && stripBoundLostResult(r)) {
        const target = locateResultTarget(r, gameRect);
        if (!target) continue;
        fresh.push({
          id: `${latest.id}-${r.spot}-lost-${fresh.length}`,
          amount: r.stake,
          pivotX: target.returnX,
          pivotY: target.returnY,
          kind: 'lost',
        });
        continue;
      }
      if (r.state !== 'won' || r.net <= 0) continue;
      const target = locateResultTarget(r, gameRect);
      if (!target) continue;
      // Always: deliver the winnings dealer → bet → player.
      fresh.push({
        id: `${latest.id}-${r.spot}-win-${fresh.length}`,
        amount: r.net,
        pivotX: target.winX,
        pivotY: target.winY,
        kind: 'win',
      });
      // Additionally: if the stake itself was returned (i.e. NOT a stays-up
      // win — odds bets, come/don't-come point hits, come-bet returns on a
      // 7), fly the stake from the bet spot to the player.
      // `recordStaysUp` writes `returned === net` (only winnings flow back),
      // whereas a normal win writes `returned === stake + winnings`, so any
      // result with `returned > net` had its stake returned.
      const stakeReturned = r.returned - r.net;
      if (stakeReturned > 0) {
        fresh.push({
          id: `${latest.id}-${r.spot}-return-${fresh.length}`,
          amount: stakeReturned,
          pivotX: target.returnX,
          pivotY: target.returnY,
          kind: 'return',
        });
      }
    }

    if (fresh.length > 0) {
      setAnimations((prev) => [...prev, ...fresh]);
    }
  }, [history, latestId]);

  const clearPendingTravel = useGameStore((s) => s.clearPendingTravel);
  const remove = (id: string) => {
    // If the finishing animation was a travel chip, tell the store the
    // strip can stop hiding its locked chip — the player's chip has
    // arrived at the new come-point.
    const finishing = animations.find((a) => a.id === id);
    if (finishing?.kind === 'travel' && finishing.travelKind && finishing.travelPoint != null) {
      clearPendingTravel(finishing.travelKind, finishing.travelPoint);
    }
    setAnimations((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div className="absolute inset-0 z-40 pointer-events-none overflow-hidden">
      {animations.map((a) => (
        <WinChip key={a.id} anim={a} onComplete={() => remove(a.id)} />
      ))}
    </div>
  );
}

/**
 * Resolve a `BetResult` to the DOM element representing where its chips
 * physically sit on the table. Most results map to a `<BetSpot id="...">`
 * directly, located via the `data-spot-id` attribute. The exception is a
 * resolved come-point / don't-come-point bet: the engine reports those with
 * `spot: 'come'` or `'dont-come'` (the banner ids), but the travelled stake
 * is rendered inside the place-N cell as a `ComeStrip` carrying
 * `data-come-kind` + `data-come-point`. When `result.pointNumber` is set,
 * use those attributes instead so the animation flies to/from the right
 * place-N cell rather than the empty banner.
 */
// Pixel layout constants for `PlaceBuyLayCell` — must stay in sync with the
// Tailwind classes in `CrapsTable.tsx`:
//   border-[3px]              → 3px on every side
//   top row    h-7            → 28px (LAY zone)
//   bottom row h-9            → 36px (PLACE / BUY zone)
//   ComeStrip is `absolute inset-x-0 top-0|bottom-0` inside the middle area,
//   so its top/bottom edge sits flush against the inner edge of the relevant
//   row. Strip height is BetBadge (40px chip) + py-1 (4 + 4) = 48px.
//
// Inside the strip's LEFT half (a `flex justify-start px-2 py-1` row with a
// 40px chip — no textual label), the chip's centre is at:
//   px-2 (8) + chipRadius (20) = 28px
// from the strip's left edge (== the cell's left content edge). We hard-code
// this offset rather than `cell.width / 4` because the chip is left-aligned
// in the strip's left half, not centred.
const CELL_BORDER = 3;
const CELL_TOP_ROW = 28;
const CELL_BOTTOM_ROW = 36;
const COME_STRIP_HEIGHT = 48;
const STRIP_LEFT_CHIP_X = 28;

interface AnimTarget {
  /** Where the winnings (dealer-delivered chip) should land. */
  winX: number;
  winY: number;
  /** Where the player's original stake should depart from. */
  returnX: number;
  returnY: number;
}

/**
 * Compute the (winnings, return) target points for a given `BetResult`,
 * in game-root–relative coordinates.
 *
 * Most spots resolve to a `<BetSpot>` (located via `data-spot-id`). For
 * those the winnings chip lands beside the placed chip via
 * `NEXT_TO_OFFSET` so the still-visible bet isn't covered, and the return
 * chip departs from the placed chip's exact centre.
 *
 * Resolved come / don't-come point bets and their odds are special: the
 * chip the player was watching sits inside a `ComeStrip` overlay at the
 * top (don't-come) or bottom (come) of a place-N cell, and that strip
 * unmounts in the very same render that triggers this animation effect
 * (because comePoints[N] / dontComePoints[N] is cleared). Target the
 * strip's known Y position within the place-N cell geometry instead. The
 * placed chip's slot is now empty, so the winnings can land *on* it
 * directly without an offset.
 */
function locateResultTarget(result: BetResult, gameRect: DOMRect): AnimTarget | null {
  // 1) Come / don't-come point hits — left half of the relevant strip.
  const stripPosition = comeStripPositionForResult(result);
  if (stripPosition && result.pointNumber != null) {
    const cell = document.querySelector(
      `[data-place-cell="${result.pointNumber}"]`,
    ) as HTMLElement | null;
    if (cell) return targetForComeStrip(cell, stripPosition, 'left-half', gameRect);
  }
  // 2) Come odds / Don't-come odds — right half of the relevant strip.
  const oddsMatch = /^(come|dont-come)-odds-(4|5|6|8|9|10)$/.exec(result.spot);
  if (oddsMatch) {
    const kind = oddsMatch[1] as 'come' | 'dont-come';
    const cell = document.querySelector(
      `[data-place-cell="${oddsMatch[2]}"]`,
    ) as HTMLElement | null;
    if (cell) {
      const position = kind === 'come' ? 'bottom' : 'top';
      return targetForComeStrip(cell, position, 'right-half', gameRect);
    }
  }
  // 3) Anything else: a normal BetSpot.
  const el = document.querySelector(`[data-spot-id="${result.spot}"]`) as HTMLElement | null;
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  // Hard ways, horn props, and any other BetSpot that uses `splitLayout`
  // render their chip in the RIGHT half of the cell — the left half holds
  // the dice icons + payout text. The bet chip's centre is therefore at
  // 75% of cell width, not 50%. Aim the animation accordingly so the
  // dealer-delivered win chip lands just to the right of the bet rather
  // than ~10px left of it (where the cell's geometric centre lives).
  const isSplit = el.getAttribute('data-split-layout') === 'true';
  const betCentreX = rect.left + rect.width * (isSplit ? 0.75 : 0.5) - gameRect.left;
  const betCentreY = rect.top + rect.height / 2 - gameRect.top;
  return {
    winX: betCentreX + NEXT_TO_OFFSET,
    winY: betCentreY,
    returnX: betCentreX,
    returnY: betCentreY,
  };
}

function comeStripPositionForResult(result: BetResult): 'top' | 'bottom' | null {
  if (result.spot === 'come') return 'bottom';
  if (result.spot === 'dont-come') return 'top';
  return null;
}

/**
 * Find the centre of the COME / DON'T-COME banner BetSpot in game-root
 * coordinates. Used as the origin of a "travel" animation when a come bet
 * moves from the banner into a place-N cell's strip.
 */
function locateBannerOrigin(
  spot: 'come' | 'dont-come',
  gameRect: DOMRect,
): { x: number; y: number } | null {
  const el = document.querySelector(`[data-spot-id="${spot}"]`) as HTMLElement | null;
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2 - gameRect.left,
    y: rect.top + rect.height / 2 - gameRect.top,
  };
}

/**
 * True for `lost` results whose stake was visible inside a `<ComeStrip>`
 * — come / don't-come point bets (the flat travelled stake, identified by
 * `pointNumber`) and their odds (`come-odds-N` / `dont-come-odds-N`). The
 * strip unmounts on resolution, so `<BetSpot>`'s own ghost-chip animation
 * can't fire; the overlay renders a stand-in instead.
 */
function stripBoundLostResult(r: BetResult): boolean {
  if ((r.spot === 'come' || r.spot === 'dont-come') && r.pointNumber != null) {
    return true;
  }
  return /^(?:come|dont-come)-odds-(?:4|5|6|8|9|10)$/.test(r.spot);
}

/**
 * Compute (winnings, return) targets for a chip rendered inside a (now-
 * unmounted) `ComeStrip` belonging to a place-N cell.
 *
 * The strip's grid-cols-2 layout puts:
 *   - the locked travelled come/DC chip in the LEFT half
 *   - the come-odds / DC-odds drop slot in the RIGHT half
 * `slot` selects which of those was the bet's home. Because the strip
 * has unmounted, no offset is needed: the winnings chip can land on the
 * exact slot the placed chip was sitting in, and the return chip departs
 * from the same point.
 */
function targetForComeStrip(
  cell: HTMLElement,
  position: 'top' | 'bottom',
  slot: 'left-half' | 'right-half',
  gameRect: DOMRect,
): AnimTarget {
  const rect = cell.getBoundingClientRect();
  // `getBoundingClientRect()` includes the cell's own 3px border, so add it
  // when measuring against the inner content edge.
  // DC strip is nudged down 3px in CrapsTable; match that offset so the
  // animation targets land on the actual chip slot.
  const DC_STRIP_TOP_NUDGE = 3;
  const stripCentreYInCell =
    position === 'top'
      ? CELL_BORDER + CELL_TOP_ROW + DC_STRIP_TOP_NUDGE + COME_STRIP_HEIGHT / 2
      : rect.height - CELL_BORDER - CELL_BOTTOM_ROW - COME_STRIP_HEIGHT / 2;
  const slotCentreXInCell =
    slot === 'left-half'
      ? STRIP_LEFT_CHIP_X
      : (rect.width * 3) / 4;
  // The chip the player placed (or the return chip standing in for it)
  // sits at the slot centre. The dealer's winnings chip lands `NEXT_TO_OFFSET`
  // to the right of it — same convention as every other bet on the table —
  // so the bet stays visible while the payout settles next to it.
  const x = rect.left + slotCentreXInCell - gameRect.left;
  const y = rect.top + stripCentreYInCell - gameRect.top;
  return { winX: x + NEXT_TO_OFFSET, winY: y, returnX: x, returnY: y };
}

function WinChip({ anim, onComplete }: { anim: WinAnim; onComplete: () => void }) {
  if (anim.kind === 'travel') {
    // Come / Don't-Come banner chip moving into the place-N cell.
    // Starts on the banner and slides smoothly to its new home.
    const ox = anim.originX ?? anim.pivotX;
    const oy = anim.originY ?? anim.pivotY;
    return (
      <motion.div
        style={{ position: 'absolute', top: -CHIP_HALF, left: -CHIP_HALF }}
        initial={{ x: ox, y: oy, opacity: 1, scale: 1 }}
        animate={{ x: anim.pivotX, y: anim.pivotY, opacity: 1, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.45, 0, 0.2, 1] }}
        onAnimationComplete={onComplete}
      >
        <BetBadge amount={anim.amount} />
      </motion.div>
    );
  }
  if (anim.kind === 'lost') {
    // Ghost-chip at the bet position floats up and fades out — matches the
    // animation `<BetSpot>` renders for its own lost stakes (see
    // `BetSpot.tsx`), kept in sync so the come-strip losses feel the same.
    return (
      <motion.div
        style={{ position: 'absolute', top: -CHIP_HALF, left: -CHIP_HALF }}
        initial={{ x: anim.pivotX, y: anim.pivotY, opacity: 1 }}
        animate={{ y: anim.pivotY - 42, opacity: 0 }}
        transition={{ duration: 1.0, ease: 'easeOut' }}
        onAnimationComplete={onComplete}
      >
        <BetBadge amount={anim.amount} />
      </motion.div>
    );
  }
  if (anim.kind === 'return') {
    // Stake-return: bet spot → player. Synced with the 'win' chip's third
    // leg — the return chip waits at the bet spot while the win chip flies
    // dealer → bet (0–0.56s) and pauses there (0.56–1.12s), then both
    // chips fly bet → player together (1.12–1.6s). They arrive at the
    // player at the same instant.
    return (
      <motion.div
        style={{ position: 'absolute', top: -CHIP_HALF, left: -CHIP_HALF }}
        initial={{ x: anim.pivotX, y: anim.pivotY, opacity: 1, scale: 1 }}
        animate={{
          x: [anim.pivotX, PLAYER_X],
          y: [anim.pivotY, PLAYER_Y],
          opacity: [1, 1],
          scale: [1, 1],
        }}
        transition={{
          delay: 1.6 * 0.7,
          duration: 1.6 * 0.3,
          ease: 'easeInOut',
        }}
        onAnimationComplete={onComplete}
      >
        <BetBadge amount={anim.amount} />
      </motion.div>
    );
  }
  return (
    <motion.div
      style={{ position: 'absolute', top: -CHIP_HALF, left: -CHIP_HALF }}
      initial={{ x: DEALER_X, y: DEALER_Y, opacity: 1, scale: 1 }}
      animate={{
        x: [DEALER_X, anim.pivotX, anim.pivotX, PLAYER_X],
        y: [DEALER_Y, anim.pivotY, anim.pivotY, PLAYER_Y],
        // Chip is fully visible the entire time — dealer → bet spot →
        // player. No fade-in, no fade-out, no scale ramp. Animation just
        // ends via `onAnimationComplete` which unmounts the chip.
        opacity: [1, 1, 1, 1],
        scale: [1, 1, 1, 1],
      }}
      transition={{
        duration: 1.6,
        times: [0, 0.35, 0.7, 1],
        ease: 'easeInOut',
      }}
      onAnimationComplete={onComplete}
    >
      <BetBadge amount={anim.amount} />
    </motion.div>
  );
}
