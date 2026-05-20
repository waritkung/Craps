// Top panel: title + Bankroll/At-Risk + Add Money/Cash Out + an inline
// "history tab" strip beneath the money showing recent dice outcomes.

import { useGameStore, totalAtRisk } from '../state/store';
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { DieFace, HistoryEntry, Roll } from '../engine/types';
import { MiniDie } from './MiniDie';
import { Dice } from './Dice';
import { playButtonSound, playWinSound } from '../sounds';

// Fixed pixel width for the Credit / In Play / Last Win amount displays so
// they don't shift horizontally as values change (e.g. $5 → $1,250 would
// otherwise reflow neighbouring elements). Wide enough for amounts up to
// ~"$999,999.99" at the current display font size.
const MONEY_DISPLAY_WIDTH = 110;

export function TopPanel() {
  const bankroll = useGameStore((s) => s.bankroll);
  const atRisk = useGameStore((s) =>
    totalAtRisk({ bets: s.bets, comePoints: s.comePoints, dontComePoints: s.dontComePoints }),
  );
  const addMoney = useGameStore((s) => s.addMoney);
  const cashOut = useGameStore((s) => s.cashOut);
  const history = useGameStore((s) => s.history);
  // "Last win" = sum of winnings (positive `net`) for every winning bet on
  // the most recent roll. Distinct from net P/L: a $5 Place-6 win shows $5
  // here even if a $10 Field loss made the round net-negative. Resets to 0
  // until the next history entry lands.
  const lastWin = useGameStore((s) => {
    const latest = s.history[0];
    if (!latest) return 0;
    let sum = 0;
    for (const r of latest.results) {
      if (r.state === 'won' && r.net > 0) sum += r.net;
    }
    return sum;
  });
  // The center of the top panel always shows the most recent roll: spinning
  // dice while `isRolling` is true, then the static dice + total afterwards.
  const isRolling = useGameStore((s) => s.isRolling);
  const lastRoll = useGameStore((s) => s.lastRoll);
  const lastTotal = useGameStore((s) => s.lastTotal);

  const [addOpen, setAddOpen] = useState(false);
  const [cashOutMessage, setCashOutMessage] = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  // Play a win-chime when a new history entry lands with at least one winning
  // bet — independent of net P/L. e.g. winning $5 on Place-6 still chimes
  // even if a $10 Field loss makes the round net-negative.
  // We track the most recent entry id to avoid replaying on unrelated re-renders.
  const lastHistoryIdRef = useRef<string | null>(null);
  useEffect(() => {
    const latest = history[0];
    if (!latest) return;
    if (lastHistoryIdRef.current === latest.id) return;
    const previousId = lastHistoryIdRef.current;
    lastHistoryIdRef.current = latest.id;
    // Skip the very first effect run (e.g. on reload after persistence
    // restored history) — only play for fresh rolls during this session.
    if (previousId === null) return;
    if (latest.results.some((r) => r.state === 'won')) playWinSound();
  }, [history]);

  const handleCashOut = () => {
    playButtonSound();
    const amount = cashOut();
    if (amount > 0) {
      setCashOutMessage(`Cashed out $${amount.toFixed(2)}.`);
      setTimeout(() => setCashOutMessage(null), 2200);
    }
  };

  return (
    <header className="flex-shrink-0 bg-black border-b-2 border-gold-700 shadow-lg">
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        {/* LEFT: Credit / In Play */}
        <div className="flex items-center gap-2 sm:gap-3">
          <Display label="Credit" amount={bankroll} accent="text-white" width={MONEY_DISPLAY_WIDTH} />
          <Divider />
          <Display label="In Play" amount={atRisk} accent="text-white" width={MONEY_DISPLAY_WIDTH} />
        </div>

        {/* CENTER: dice + roll total. Always visible once a roll has happened. */}
        <RollStrip isRolling={isRolling} lastRoll={lastRoll} lastTotal={lastTotal} />

        {/* RIGHT: Last Win + action buttons */}
        <div className="flex items-center gap-2 sm:gap-3">
          <Display label="Last Win" amount={lastWin} accent="text-white" width={MONEY_DISPLAY_WIDTH} align="right" />
          <Divider />
          <button
            onClick={() => { playButtonSound(); setAddOpen(true); }}
            className="px-3 py-2 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-white font-display tracking-wider text-xs sm:text-sm shadow-md"
          >
            ADD MONEY
          </button>
          <button
            onClick={handleCashOut}
            className="px-3 py-2 rounded-md bg-rose-800/80 hover:bg-rose-700 text-white font-display tracking-wider text-xs sm:text-sm shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={bankroll <= 0}
          >
            CASH OUT
          </button>
        </div>
      </div>

      {/* Inline history tab — recent dice outcomes */}
      <HistoryStrip
        history={history}
        expanded={historyExpanded}
        onToggle={() => setHistoryExpanded((v) => !v)}
      />

      <AnimatePresence>
        {cashOutMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-16 right-6 bg-black/90 border border-gold-400/70 text-gold-400 px-4 py-2 rounded-md font-display z-30"
          >
            {cashOutMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {addOpen && <AddMoneyModal onClose={() => setAddOpen(false)} onAdd={addMoney} />}
    </header>
  );
}

interface HistoryStripProps {
  history: HistoryEntry[];
  expanded: boolean;
  onToggle: () => void;
}

function HistoryStrip({ history, expanded, onToggle }: HistoryStripProps) {
  const recent = history.slice(0, expanded ? 32 : 16);

  return (
    // `items-start` so when expanded (multi-row pills) the ROLLS label and
    // the COLLAPSE/MORE button stay anchored to the FIRST pill row instead
    // of drifting to the vertical center of the whole stack. The mt-[7px]
    // on the label and button compensates for items-start so they appear
    // optically centered with a single pill row when unexpanded — the net
    // result is that COLLAPSE sits at the exact same y as MORE, regardless
    // of expand state.
    <div className="border-t border-gold-700/40 bg-black/35 px-4 py-1.5 flex items-start gap-3 overflow-hidden">
      <span className="mt-[7px] text-[9px] tracking-[0.25em] text-gold-400/60 font-body whitespace-nowrap">
        ROLLS
      </span>
      <div className={[
        'flex items-center gap-1.5 flex-1 min-w-0',
        expanded ? 'flex-wrap' : 'overflow-x-auto scrollbar-hide',
      ].join(' ')}>
        {recent.length === 0 ? (
          <span className="text-[10px] text-gold-400/40 italic">no rolls yet</span>
        ) : (
          recent.map((h) => <HistoryPill key={h.id} entry={h} />)
        )}
      </div>
      <button
        onClick={onToggle}
        className="mt-[7px] flex-shrink-0 text-gold-400/80 hover:text-gold-400 px-1.5 py-0.5 border border-gold-700/60 rounded text-[9px] tracking-widest"
      >
        {expanded ? 'COLLAPSE' : 'MORE'}
      </button>
    </div>
  );
}

/**
 * Per-roll history pill. Fixed-size box (`w-16`) so every pill is the same
 * width regardless of total digit count; gold border throughout. Only the
 * roll-total digit is colored, by pass-line outcome:
 *   green = pass line won (come-out 7/11, or the point hit in point phase)
 *   red   = pass line lost (come-out 2/3/12, or 7 in point phase)
 *   gold  = neither (point established, or any non-line-resolving roll)
 */
function HistoryPill({ entry }: { entry: HistoryEntry }) {
  const passLineOutcome: 'win' | 'lose' | 'neutral' = (() => {
    if (entry.phaseBefore === 'come-out') {
      if (entry.total === 7 || entry.total === 11) return 'win';
      if (entry.total === 2 || entry.total === 3 || entry.total === 12) return 'lose';
      return 'neutral';
    }
    if (entry.total === entry.pointBefore) return 'win';
    if (entry.total === 7) return 'lose';
    return 'neutral';
  })();
  const totalColor =
    passLineOutcome === 'win'
      ? 'text-emerald-400'
      : passLineOutcome === 'lose'
        ? 'text-rose-400'
        : 'text-gold-400';

  return (
    <div
      title={`${entry.roll[0]}+${entry.roll[1]}=${entry.total}${entry.sevenOut ? ' (seven out)' : ''}`}
      className="flex-shrink-0 inline-flex items-center justify-center gap-1 w-16 h-7 rounded-md bg-black/40 border border-gold-700/60"
    >
      <MiniDie face={entry.roll[0]} size={14} />
      <MiniDie face={entry.roll[1]} size={14} />
      {/* Extra 3px between the dice and the total number, on top of the
          existing 4px gap-1 separator between the two dice. */}
      <span
        className={`font-display font-bold ${totalColor}`}
        style={{ marginLeft: 3, fontSize: 15, lineHeight: 1 }}
      >
        {entry.total}
      </span>
    </div>
  );
}

interface DisplayProps {
  label: string;
  amount: number;
  accent?: string;
  big?: boolean;
  /** Fixed pixel width for the column. Pass a number to lock the slot so
   * neighbouring elements don't reflow as the amount changes. */
  width?: number;
  /** Horizontal alignment of the label + amount inside the column. */
  align?: 'left' | 'right';
}

function Display({
  label,
  amount,
  accent = 'text-white',
  big = false,
  width,
  align = 'left',
}: DisplayProps) {
  return (
    <motion.div
      key={amount}
      initial={{ scale: 1 }}
      animate={{ scale: [1.08, 1] }}
      transition={{ duration: 0.3 }}
      className={`flex flex-col ${align === 'right' ? 'items-end' : 'items-start'}`}
      style={width != null ? { width, flex: 'none' } : undefined}
    >
      <span className="font-body text-[10px] tracking-[0.25em] uppercase text-white/70">
        {label}
      </span>
      <span
        className={[
          'font-display font-bold leading-none',
          big ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-xl',
          accent,
        ].join(' ')}
      >
        ${amount.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}
      </span>
    </motion.div>
  );
}

function Divider() {
  return <div className="w-px h-10 bg-white/30" />;
}

/**
 * Center strip on the top panel — always shows two dice + the roll total.
 *   - While `isRolling` → live spinning <Dice />, total slot reserves space
 *     but its text is hidden so the dice don't shift.
 *   - After a roll → actual dice faces + total.
 *   - Before any roll → a stable random fallback so the strip is never empty.
 *
 * The total is rendered in a fixed-width slot (`minWidth: 36`) and visibility
 * is toggled (rather than mounting/unmounting) so the dice stay at the same
 * horizontal position across all three states.
 */
function RollStrip({
  isRolling,
  lastRoll,
  lastTotal,
}: {
  isRolling: boolean;
  lastRoll: Roll | null;
  lastTotal: number | null;
}) {
  // Fallback for fresh sessions / pre-first-roll. Computed once via a ref so
  // the dice don't re-roll their faces on every render.
  const fallback = useRef<{ roll: Roll; total: number } | null>(null);
  if (fallback.current === null) {
    const die = (): DieFace => ((Math.floor(Math.random() * 6) + 1) as DieFace);
    const r: Roll = [die(), die()];
    fallback.current = { roll: r, total: r[0] + r[1] };
  }

  const displayRoll: Roll = lastRoll ?? fallback.current.roll;
  const displayTotal: number = lastTotal ?? fallback.current.total;

  return (
    <div className="flex-1 flex items-center justify-center min-w-0 px-3">
      <div className="flex items-center" style={{ gap: 15 }}>
        <Dice roll={displayRoll} rolling={isRolling} size={32} gap={8} />
        <span
          className="font-display font-extrabold text-gold-400 text-3xl leading-none"
          style={{
            minWidth: 36,
            textAlign: 'left',
            visibility: isRolling ? 'hidden' : 'visible',
          }}
        >
          {displayTotal}
        </span>
      </div>
    </div>
  );
}

interface AddMoneyModalProps {
  onClose: () => void;
  onAdd: (amount: number) => void;
}

function AddMoneyModal({ onClose, onAdd }: AddMoneyModalProps) {
  const [custom, setCustom] = useState('');
  const presets = [50, 100, 200, 500, 1000];

  const submit = (amount: number) => {
    if (amount > 0) {
      onAdd(amount);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-felt-900 border-2 border-gold-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl text-gold-400 tracking-widest mb-4 text-center">
          ADD MONEY
        </h2>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {presets.map((p) => (
            <button
              key={p}
              onClick={() => submit(p)}
              className="px-3 py-3 rounded-md bg-felt-700 hover:bg-felt-600 text-gold-400 font-display tracking-wider border border-gold-700/60"
            >
              ${p}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            value={custom}
            onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="Custom"
            className="flex-1 px-3 py-2 rounded-md bg-black/40 border border-gold-700/60 text-gold-400 placeholder-gold-700/60 outline-none focus:border-gold-400"
          />
          <button
            onClick={() => submit(Number(custom))}
            className="px-4 py-2 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white font-display"
          >
            ADD
          </button>
        </div>
        <button
          onClick={onClose}
          className="mt-4 w-full py-2 rounded-md text-gold-400/80 hover:text-gold-400 hover:bg-black/30 font-body text-sm"
        >
          Cancel
        </button>
      </motion.div>
    </div>
  );
}
