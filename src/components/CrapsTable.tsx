// Craps table laid out per the user's revised sketch.
//
//   ┌──────────────────────────────────────────────────────────┐
//   │             SMALL    |    ALL    |    TALL               │  ATS strip
//   ├──────────────────────────────────────────┬───────────────┤
//   │  4   5   6   8   9   10                  │  ⚁⚁ | ⚂⚂      │  hard ways (dice)
//   │  (each cell:                             │  ⚃⚃ | ⚄⚄      │
//   │   ┌─────────┬───┐                        │   C    E      │  Craps & Eleven
//   │   │ COME pt │LAY│                        │  ── SEVEN ──  │
//   │   ├─────────┴───┤                        │  ⚀⚀ ⚀⚁ ⚄⚅ ⚅⚅  │  horn props (dice)
//   │   │ DC pt       │                        │  ── HORN ──   │
//   │   │   N         │                        │   ATS tracker │
//   │   ├──────┬──────┤                        │               │
//   │   │PLACE │ BUY  │                        │               │
//   │   └──────┴──────┘)                       │               │
//   ├──────────────────────────────────────────┴───────────────┤
//   │ DON'T COME ⚀⚁⚀⚁  (above)                                  │
//   │ COME                                                      │
//   │ FIELD                                                     │
//   │ DON'T PASS  ⚅⚅                          | DP ODDS         │
//   │ PASS LINE                               | PASS ODDS       │
//   └───────────────────────────────────────────────────────────┘

import { useGameStore } from '../state/store';
import { BetSpot } from './BetSpot';
import { Puck } from './Puck';
import { AtsTracker } from './AtsTracker';
import { BetBadge } from './BetBadge';
import { MiniDie } from './MiniDie';
import type { DieFace, PointNumber } from '../engine/types';

export function CrapsTable() {
  const phase = useGameStore((s) => s.phase);
  const point = useGameStore((s) => s.point);
  const atsHits = useGameStore((s) => s.atsHits);
  const comePoints = useGameStore((s) => s.comePoints);
  const dontComePoints = useGameStore((s) => s.dontComePoints);
  const pendingTravels = useGameStore((s) => s.pendingTravels);

  return (
    <div className="felt-texture border-4 border-gold-700 shadow-2xl p-4 md:p-5 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden relative">
      {/* Top header: ATS strip on the left, ATS counter on the right (same row). */}
      <div className="grid grid-cols-12 gap-3 h-14 flex-shrink-0">
        <div className="col-span-9 flex items-center">
          <BetSpot
            id="ats-small"
            label="SMALL"
            sublabel="2 · 3 · 4 · 5 · 6"
            payoutLabel="34 TO 1"
            className="!w-[200px] !h-full !border-solid !rounded-none bg-gradient-to-br from-red-900/40 to-red-700/20"
          />
          <BetSpot
            id="ats-all"
            label="ALL"
            sublabel="all numbers"
            payoutLabel="174 TO 1"
            className="!w-[200px] !h-full !border-solid !rounded-none bg-gradient-to-br from-amber-900/50 to-amber-600/20 -ml-[3px]"
          />
          <BetSpot
            id="ats-tall"
            label="TALL"
            sublabel="8 · 9 · 10 · 11 · 12"
            payoutLabel="34 TO 1"
            className="!w-[200px] !h-full !border-solid !rounded-none bg-gradient-to-br from-red-900/40 to-red-700/20 -ml-[3px]"
          />
        </div>
        <div className="col-span-3 flex items-center">
          <AtsTracker hits={atsHits} />
        </div>
      </div>

      {/* Main board: left big block + right narrow block */}
      <div className="grid grid-cols-12 gap-3 flex-1 min-h-0">
        {/* LEFT: place numbers row + banners — no gaps; adjacent borders are merged
            via negative margins so each shared edge reads as a single 2px line. */}
        <div className="col-span-9 flex flex-col min-h-0">
          {/* Puck row — 7 columns matching the numbers + DC below */}
          <div className="grid grid-cols-7 gap-1.5 flex-shrink-0">
            {([4, 5, 6, 8, 9, 10] as const).map((n) => (
              <div key={n} className="flex justify-center items-center h-14">
                {phase === 'point' && point === n && <Puck phase={phase} point={point} />}
              </div>
            ))}
            {/* DC slot — puck lives here when puck is OFF */}
            <div className="flex justify-center items-center h-14">
              {phase === 'come-out' && <Puck phase={phase} point={point} />}
            </div>
          </div>

          {/* Place numbers row + DON'T COME as 7th cell — no gaps, borders merged */}
          <div className="grid grid-cols-7 flex-[2] min-h-0">
            {([4, 5, 6, 8, 9, 10] as const).map((n, i) => (
              <PlaceBuyLayCell
                key={n}
                num={n}
                comePoint={comePoints[n] ?? 0}
                dontComePoint={dontComePoints[n] ?? 0}
                comeTravelPending={pendingTravels.come.includes(n)}
                dontComeTravelPending={pendingTravels.dontCome.includes(n)}
                className={i > 0 ? '-ml-[3px]' : ''}
              />
            ))}
            {/* DON'T COME — 7th cell, always visible */}
            <BetSpot id="dont-come" className="min-h-0 bg-slate-800/40 text-sm -ml-[3px]">
              <BarLabel text="DON'T COME" face1={6} face2={6} stack />
            </BetSpot>
          </div>

          {/* Stacked banners — Come, Field, Don't Pass / Pass Line with adjacent odds.
              COME is wrapped in the same row structure as PASS LINE so the two
              outer flex containers compute identical heights. */}
          <div className="flex flex-[0.55] min-h-0 -mt-[3px]">
            <BetSpot id="come" className="flex-1 bg-felt-700/60 text-base !text-red-400">
              <span className="font-display font-bold whitespace-nowrap">COME</span>
            </BetSpot>
          </div>
          <BetSpot id="field" className="flex-[1.0] min-h-0 -mt-[3px]">
            <div className="flex flex-col items-center gap-1 leading-none">
              {/* Numbers row: PAYS DOUBLE | 2 · 3 · 4 · 9 · 10 · 11 · 12 | PAYS TRIPLE */}
              <div className="flex items-center gap-3 font-display font-bold text-gold-400">
                <FieldEdge label="PAYS" sub="DOUBLE" n={2} />
                <div className="flex items-center gap-2 text-xl">
                  <span>3</span>
                  <FieldDot />
                  <span>4</span>
                  <FieldDot />
                  <span>9</span>
                  <FieldDot />
                  <span>10</span>
                  <FieldDot />
                  <span>11</span>
                </div>
                <FieldEdge label="PAYS" sub="TRIPLE" n={12} />
              </div>
              <div className="text-base font-display font-bold text-gold-400">FIELD</div>
            </div>
          </BetSpot>
          {/* Don't Pass + Don't Pass Odds split */}
          <div className="flex flex-[0.55] min-h-0 -mt-[3px]">
            <BetSpot
              id="dont-pass"
              className="flex-1 bg-gradient-to-br from-slate-800/70 to-slate-700/30 text-base tracking-[0.25em]"
            >
              <BarLabel text="DON'T PASS" face1={6} face2={6} />
            </BetSpot>
            <BetSpot
              id="dont-pass-odds"
              label="DP ODDS"
              className="w-32 text-base bg-slate-900/50 -ml-[3px]"
              badgeSize="sm"
            />
          </div>
          {/* Pass Line + Pass Odds split */}
          <div className="flex flex-[0.55] min-h-0 -mt-[3px]">
            <BetSpot
              id="pass-line"
              className="flex-1 bg-gradient-to-br from-felt-700/80 to-felt-600/50 border-gold-400 text-base !text-blue-400"
            >
              <span className="font-display font-bold whitespace-nowrap">PASS LINE</span>
            </BetSpot>
            <BetSpot
              id="pass-odds"
              label="PASS ODDS"
              className="w-32 text-base bg-felt-700/40 -ml-[3px]"
              badgeSize="sm"
            />
          </div>
        </div>

        {/* RIGHT: hard ways + C/E + SEVEN + HORN block.
            Flex values mirror the LEFT column so each row aligns: the empty spacer
            at the top matches the puck row's height, and the rest match
            place-numbers / COME / FIELD / DON'T PASS+PASS LINE.
            No vertical gap so the borders line up with the LEFT column's borders. */}
        <div className="col-span-3 flex flex-col min-h-0">
          {/* Spacer matching the LEFT column's puck row, so hard ways aligns with the place numbers below it. */}
          <div className="h-14 flex-shrink-0" />
          {/* Hard ways 2x2 (dice icons) — same flex value as horn props below
              so each cell is the same physical size. Negative margins merge
              adjacent borders into a single 2px line. */}
          <div className="grid grid-cols-2 flex-[1.2] min-h-0">
            <BetSpot id="hard-6" splitLayout>
              <DiceLabel face={3} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">9 TO 1</span>
            </BetSpot>
            <BetSpot id="hard-4" className="-ml-[3px]" splitLayout>
              <DiceLabel face={2} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">7 TO 1</span>
            </BetSpot>
            <BetSpot id="hard-8" className="-mt-[3px]" splitLayout>
              <DiceLabel face={4} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">9 TO 1</span>
            </BetSpot>
            <BetSpot id="hard-10" className="-ml-[3px] -mt-[3px]" splitLayout>
              <DiceLabel face={5} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">7 TO 1</span>
            </BetSpot>
          </div>

          {/* C / C&E / E circles */}
          <div className="flex justify-center items-center gap-2 flex-[0.55] min-h-0 py-4">
            <CircleSpot id="any-craps" letter="C" tooltip="Any Craps · 7 TO 1" />
            <CircleSpot id="cne" letter="C&E" tooltip="Craps & Eleven · 3 TO 1 / 7 TO 1" />
            <CircleSpot id="eleven" letter="E" tooltip="Eleven · 15 TO 1" />
          </div>

          {/* SEVEN (Any 7) — same flex value as HORN BET below so heights match */}
          <BetSpot
            id="any-7"
            className="flex-[0.35] min-h-0 bg-rose-900/30 text-base tracking-widest"
          >
            <div className="flex flex-col items-center justify-center leading-none">
              <span className="font-display font-bold tracking-widest">SEVEN</span>
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-1">4 TO 1</span>
            </div>
          </BetSpot>

          {/* Horn props 2x2 — same flex value as hard ways above so cells
              are the same physical size. -mt-[3px] merges with SEVEN's bottom border. */}
          <div className="grid grid-cols-2 flex-[1.2] min-h-0 -mt-[3px]">
            <BetSpot id="prop-2" badgeSize="sm" splitLayout>
              <DiceLabel face1={1} face2={1} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">30 TO 1</span>
            </BetSpot>
            <BetSpot id="prop-12" className="-ml-[3px]" badgeSize="sm" splitLayout>
              <DiceLabel face1={6} face2={6} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">30 TO 1</span>
            </BetSpot>
            <BetSpot id="prop-3" className="-mt-[3px]" badgeSize="sm" splitLayout>
              <DiceLabel face1={1} face2={2} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">15 TO 1</span>
            </BetSpot>
            <BetSpot id="prop-11" className="-ml-[3px] -mt-[3px]" badgeSize="sm" splitLayout>
              <DiceLabel face1={5} face2={6} />
              <span className="text-[9px] text-gold-400/70 font-body normal-case mt-0.5">15 TO 1</span>
            </BetSpot>
          </div>

          {/* HORN BET — bottom bar, same flex value as SEVEN so heights match.
              -mt-[3px] merges with the horn props' bottom border. */}
          <BetSpot id="horn" className="flex-[0.35] min-h-0 bg-amber-900/30 text-base -mt-[3px]">
            <span className="font-display font-bold tracking-widest">HORN BET</span>
          </BetSpot>

        </div>
      </div>


    </div>
  );
}

/**
 * Single number cell layout, per sketch:
 *
 *   ┌────────────┬────┐
 *   │ come-pt    │ LAY│   <- top-left: come-bet's traveled chip; top-right: LAY zone
 *   ├────────────┴────┤
 *   │ [DC chip|ODDS]  │   <- grey overlay just below LAY when DC has travelled
 *   │      N          │      big numeral decoration fills the middle
 *   │ [C  chip|ODDS]  │   <- grey overlay just above PLACE when C has travelled
 *   ├──────────┬──────┤
 *   │ PLACE    │ BUY  │   <- bottom-left/right: PLACE / BUY zones
 *   └──────────┴──────┘
 *
 * The C / DC overlays only render when their travelled chip exists; otherwise
 * the middle of the cell is just the big numeral.
 */
interface PlaceBuyLayProps {
  num: PointNumber;
  comePoint: number;
  dontComePoint: number;
  /** When true, hide the come strip's locked chip — a travel animation
   *  is mid-flight and will reveal the chip on completion. */
  comeTravelPending?: boolean;
  /** Same as `comeTravelPending` but for the don't-come strip. */
  dontComeTravelPending?: boolean;
  /** Extra classes (used for negative-margin border merging). */
  className?: string;
}

function PlaceBuyLayCell({
  num,
  comePoint,
  dontComePoint,
  comeTravelPending = false,
  dontComeTravelPending = false,
  className = '',
}: PlaceBuyLayProps) {
  const placeId = `place-${num}` as const;
  const buyId = `buy-${num}` as const;
  const layId = `lay-${num}` as const;
  const comeOddsId = `come-odds-${num}` as const;
  const dontComeOddsId = `dont-come-odds-${num}` as const;

  return (
    // `data-place-cell` is a stable handle for the win-animation overlay:
    // when a come / don't-come point resolves, the floating ComeStrip
    // showing the travelled chip is unmounted before the animation effect
    // runs (because comePoints[N] is already cleared in state). Aiming the
    // animation at the place-N cell itself keeps it visible to the player
    // — they see the win chip arrive at the number where their come bet
    // was sitting.
    <div
      data-place-cell={num}
      className={`relative flex flex-col min-w-0 min-h-0 border-[3px] border-gold-500/70 bg-felt-800/50 ${className}`}
    >
      {/* Big numeral (or word for 6/9 to disambiguate) as decorative background, behind everything */}
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-center pointer-events-none"
      >
        <span
          className="font-display font-extrabold leading-none text-gold-400/55"
          style={
            num === 6 || num === 9
              ? { fontSize: 'clamp(1.6rem, 3vw, 2.6rem)', transform: 'rotate(-10deg)', letterSpacing: '0.05em' }
              : { fontSize: 'clamp(3rem, 6vw, 5.5rem)' }
          }
        >
          {num === 6 ? 'SIX' : num === 9 ? 'NINE' : num}
        </span>
      </div>

      {/* Top row: empty | LAY zone */}
      <div className="grid grid-cols-2 relative z-10 flex-shrink-0 h-7">
        <div /> {/* empty top-left */}
        <BetSpot
          id={layId}
          className="!border-0 !border-l-[3px] !border-b-[3px] !border-solid !rounded-none h-full text-[9px] tracking-[0.18em]"
          showStack
          badgeSize="sm"
        >
          <span className="text-gold-400/80 font-bold">LAY</span>
        </BetSpot>
      </div>

      {/* Middle: big numeral with floating grey overlays for traveled bets. */}
      <div className="relative z-10 flex-1 min-h-0">
        {/* Don't-Come — appears just below LAY, only when a DC bet has travelled
            here AND no travel animation is currently in flight. The strip
            (grey backdrop + odds slot) stays unmounted until the travelling
            chip has arrived so the destination doesn't pre-render. */}
        {dontComePoint > 0 && !dontComeTravelPending && (
          <ComeStrip
            label="DC"
            amount={dontComePoint}
            oddsId={dontComeOddsId}
            position="top"
            num={num}
          />
        )}
        {/* Come — same rule as DC above; mounted only after the travel
            animation completes. */}
        {comePoint > 0 && !comeTravelPending && (
          <ComeStrip
            label="C"
            amount={comePoint}
            oddsId={comeOddsId}
            position="bottom"
            num={num}
          />
        )}
      </div>

      {/* Bottom row: PLACE | BUY */}
      <div className="grid grid-cols-2 relative z-10 flex-shrink-0 h-9">
        <BetSpot
          id={placeId}
          className="!border-0 !border-t-[3px] !border-r-[3px] !border-solid !rounded-none h-full text-[10px] tracking-[0.18em]"
          showStack
          badgeSize="sm"
        >
          <span className="text-gold-400/90 font-bold">PLACE</span>
        </BetSpot>
        <BetSpot
          id={buyId}
          className="!border-0 !border-t-[3px] !border-solid !rounded-none h-full text-[10px] tracking-[0.18em]"
          showStack
          badgeSize="sm"
        >
          <span className="text-gold-400/90 font-bold">BUY</span>
        </BetSpot>
      </div>
    </div>
  );
}

/**
 * Floating grey strip rendered inside the place-cell's middle area when a Come
 * (or Don't Come) bet has travelled to this number. Shows the locked traveled
 * chip on the left and an ODDS drop slot on the right.
 *
 * `position="top"` anchors the strip just below LAY (used for Don't Come).
 * `position="bottom"` anchors it just above PLACE/BUY (used for Come).
 */
function ComeStrip({
  label,
  amount,
  oddsId,
  position,
  num,
}: {
  label: 'C' | 'DC';
  amount: number;
  oddsId: BetSpotId;
  position: 'top' | 'bottom';
  num: PointNumber;
}) {
  return (
    <div
      // The win-animation overlay locates these strips via these data
      // attributes so it can fly chips to/from the place-N cell where the
      // travelled come / don't-come stake actually shows (rather than the
      // empty COME / DON'T-COME banner where the engine's `spot` field
      // points).
      data-come-kind={label === 'C' ? 'come' : 'dont-come'}
      data-come-point={num}
      className={[
        'absolute inset-x-0 z-20 grid grid-cols-2',
        'bg-slate-700/80 border-y-[2px] border-slate-500',
      ].join(' ')}
      // DC strip nudged down 3px so it doesn't sit flush against the LAY
      // row's bottom border — a small visual gap reads cleaner.
      style={position === 'top' ? { top: 3 } : { bottom: 0 }}
    >
      {/* Left half: travelled chip — aligned under the empty top-left / above PLACE.
          The come / don't-come chip is identifiable from its strip position
          (bottom strip == COME, top strip == DON'T COME), so the textual
          "C" / "DC" label is omitted to keep the chip area clean. */}
      <div className="flex items-center justify-start px-2 py-1">
        <BetBadge amount={amount} size="sm" locked />
      </div>
      {/* Right half: ODDS drop slot — vertically aligned with LAY (top) / BUY (bottom) */}
      <BetSpot
        id={oddsId}
        className="!border-0 !rounded-none !min-h-0 !bg-transparent text-[10px] tracking-widest"
        badgeSize="sm"
      >
        <span className="text-white/85 font-bold">ODDS</span>
      </BetSpot>
    </div>
  );
}

/** Two dice with optional faces — used to label hard ways and horn props. */
function DiceLabel({ face, face1, face2 }: { face?: DieFace; face1?: DieFace; face2?: DieFace }) {
  // If `face` provided (hard way), render the same die twice. Else render the pair.
  const a = face ?? face1!;
  const b = face ?? face2!;
  return (
    <div className="flex items-center justify-center gap-1">
      <MiniDie face={a} size={22} />
      <MiniDie face={b} size={22} />
    </div>
  );
}

/**
 * Banner label like "DON'T PASS  ⚅⚅" with the bar dice rendered inline.
 * When `stack` is true, every word + BAR + dice each get their own line —
 * used for the narrow DON'T COME column where horizontal text would wrap.
 */
function BarLabel({
  text,
  face1,
  face2,
  stack = false,
}: {
  text: string;
  face1: DieFace;
  face2: DieFace;
  stack?: boolean;
}) {
  if (stack) {
    const words = text.split(' ');
    return (
      <div className="flex flex-col items-center justify-center gap-1 leading-none">
        {words.map((w) => (
          <span key={w} className="font-display font-bold">
            {w}
          </span>
        ))}
        <span className="font-display font-bold">BAR</span>
        <span className="flex items-center gap-1">
          <MiniDie face={face1} size={22} />
          <MiniDie face={face2} size={22} />
        </span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-center gap-1.5 leading-none flex-wrap">
      <span className="font-display font-bold whitespace-nowrap">{text}</span>
      <span className="flex items-center gap-1">
        <span className="font-display font-bold">BAR</span>
        <MiniDie face={face1} size={22} />
        <MiniDie face={face2} size={22} />
      </span>
    </div>
  );
}

/** Circled 2 or 12 with a "PAYS DOUBLE/TRIPLE" caption above and below. */
function FieldEdge({ label, sub, n }: { label: string; sub: string; n: number }) {
  return (
    <div className="flex flex-col items-center gap-0.5 leading-none">
      <span className="text-[8px] tracking-widest font-body text-gold-400/80">{label}</span>
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full border-2 border-gold-400 text-base font-bold text-gold-400">
        {n}
      </span>
      <span className="text-[8px] tracking-widest font-body text-gold-400/80">{sub}</span>
    </div>
  );
}

/** Decorative dot between field numbers. */
function FieldDot() {
  return <span className="inline-block w-1 h-1 rounded-full bg-gold-400/70" />;
}

interface CircleSpotProps {
  id: 'any-craps' | 'eleven' | 'cne';
  letter: string;
  tooltip: string;
}

function CircleSpot({ id, letter, tooltip }: CircleSpotProps) {
  // Multi-char labels (e.g. "C&E") get a smaller, tighter font so they fit the circle.
  const multiChar = letter.length > 1;
  return (
    <div className="relative" title={tooltip}>
      <BetSpot
        id={id}
        className="!rounded-full !border-2 w-12 h-12 !p-0"
        badgeSize="sm"
      >
        <span
          className="font-display font-extrabold text-gold-400"
          style={multiChar ? { fontSize: 13, letterSpacing: '-0.04em' } : { fontSize: 18 }}
        >
          {letter}
        </span>
      </BetSpot>
    </div>
  );
}
