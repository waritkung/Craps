// History modal: scrollable round-by-round log + bottom totals.

import { useGameStore } from '../state/store';
import { motion } from 'framer-motion';
import type { HistoryEntry } from '../engine/types';

interface HistoryModalProps {
  onClose: () => void;
}

export function HistoryModal({ onClose }: HistoryModalProps) {
  const history = useGameStore((s) => s.history);
  const cashHistory = useGameStore((s) => s.cashHistory);

  const totals = computeTotals(history);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        className="bg-felt-900 border-2 border-gold-700 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b border-gold-700/50 flex items-center justify-between">
          <h2 className="font-display text-xl text-gold-400 tracking-widest">HISTORY</h2>
          <button
            onClick={onClose}
            className="text-gold-400/80 hover:text-gold-400 text-2xl leading-none"
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {/* Totals */}
        <div className="grid grid-cols-3 gap-2 px-6 py-3 border-b border-gold-700/50 bg-black/30">
          <Totals label="Total Won" value={`$${totals.won}`} accent="text-emerald-400" />
          <Totals label="Total Lost" value={`$${totals.lost}`} accent="text-rose-400" />
          <Totals
            label="Net"
            value={`${totals.net >= 0 ? '+' : '−'}$${Math.abs(totals.net)}`}
            accent={totals.net >= 0 ? 'text-emerald-400' : 'text-rose-400'}
          />
        </div>

        {/* Cash transactions summary */}
        {cashHistory.length > 0 && (
          <div className="px-6 py-2 border-b border-gold-700/30 bg-black/20 text-xs flex gap-3 text-gold-400/80 font-body">
            {cashHistory.slice(-5).reverse().map((c) => (
              <span key={c.id}>
                {c.kind === 'add' ? '+' : '−'}${c.amount}
              </span>
            ))}
          </div>
        )}

        {/* Roll history list */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {history.length === 0 ? (
            <div className="text-center text-gold-400/60 font-body py-12">
              No rolls yet — place a bet and roll the dice!
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {history.map((h) => (
                <RollRow key={h.id} entry={h} />
              ))}
            </ul>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function Totals({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="text-center">
      <div className="text-[10px] tracking-[0.2em] text-gold-400/70 uppercase">{label}</div>
      <div className={`font-display text-lg ${accent}`}>{value}</div>
    </div>
  );
}

function RollRow({ entry }: { entry: HistoryEntry }) {
  const time = new Date(entry.timestamp).toLocaleTimeString();
  const sign = entry.bankrollDelta > 0 ? '+' : entry.bankrollDelta < 0 ? '−' : '';
  const deltaText = `${sign}$${Math.abs(entry.bankrollDelta)}`;
  const deltaColor =
    entry.bankrollDelta > 0
      ? 'text-emerald-400'
      : entry.bankrollDelta < 0
        ? 'text-rose-400'
        : 'text-gold-400/60';

  const wonResults = entry.results.filter((r) => r.state === 'won');
  const lostResults = entry.results.filter((r) => r.state === 'lost');

  return (
    <li className="bg-black/30 border border-gold-700/40 rounded-md px-3 py-2 grid grid-cols-[auto_1fr_auto] items-center gap-3">
      <div className="flex items-center gap-2">
        <DieMini face={entry.roll[0]} />
        <DieMini face={entry.roll[1]} />
        <span className="font-display text-lg text-gold-400 ml-1">{entry.total}</span>
      </div>
      <div className="text-xs text-gold-400/80 font-body min-w-0">
        <div className="flex flex-wrap gap-x-3">
          {entry.sevenOut && <span className="text-rose-400 font-bold">SEVEN-OUT</span>}
          {entry.phaseAfter === 'point' && entry.phaseBefore === 'come-out' && (
            <span className="text-amber-300">Point set: {entry.pointAfter}</span>
          )}
          {entry.phaseAfter === 'come-out' && entry.phaseBefore === 'point' && !entry.sevenOut && (
            <span className="text-emerald-400">Point made!</span>
          )}
          {wonResults.length > 0 && (
            <span className="text-emerald-400/90">Won: {wonResults.map(r => labelOf(r.spot)).join(', ')}</span>
          )}
          {lostResults.length > 0 && (
            <span className="text-rose-400/80">Lost: {lostResults.map(r => labelOf(r.spot)).join(', ')}</span>
          )}
        </div>
        <div className="text-[10px] text-gold-400/50 mt-0.5">{time}</div>
      </div>
      <div className={`font-display text-base ${deltaColor}`}>{deltaText}</div>
    </li>
  );
}

function DieMini({ face }: { face: number }) {
  return (
    <div className="w-5 h-5 rounded bg-white text-black flex items-center justify-center text-[10px] font-bold">
      {face}
    </div>
  );
}

function labelOf(spot: string): string {
  return spot.replace(/-/g, ' ');
}

function computeTotals(history: HistoryEntry[]): { won: number; lost: number; net: number } {
  let won = 0;
  let lost = 0;
  for (const h of history) {
    for (const r of h.results) {
      if (r.state === 'won') won += r.net;
      else if (r.state === 'lost') lost += -r.net; // r.net is negative on loss
    }
  }
  return { won, lost, net: won - lost };
}
