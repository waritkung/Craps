// Bottom panel: chip rack (1,2,3,5,6,10,25,50,100), Clear All, Repeat, Roll.

import { useGameStore } from '../state/store';
import { CHIP_VALUES, type ChipValue } from '../engine/chips';
import { Chip } from './Chip';
import { motion } from 'framer-motion';
import { setDragPayload } from './dnd';
import { playButtonSound, playChipSelectSound, playDiceSound } from '../sounds';

export function BottomPanel() {
  const selectedChip = useGameStore((s) => s.selectedChip);
  const selectChip = useGameStore((s) => s.selectChip);
  const clearAllBets = useGameStore((s) => s.clearAllBets);
  const repeatLastBets = useGameStore((s) => s.repeatLastBets);
  const undoLastBet = useGameStore((s) => s.undoLastBet);
  const roll = useGameStore((s) => s.roll);
  const isRolling = useGameStore((s) => s.isRolling);
  const bankroll = useGameStore((s) => s.bankroll);
  const hasBets = useGameStore(
    (s) =>
      Object.values(s.bets).some((v) => (v ?? 0) > 0) ||
      Object.values(s.comePoints).some((v) => (v ?? 0) > 0) ||
      Object.values(s.dontComePoints).some((v) => (v ?? 0) > 0),
  );
  const lastRoundBets = useGameStore((s) => s.lastRoundBets);
  // Undo is enabled whenever there's at least one chip placement on the
  // current-round stack.
  const canUndo = useGameStore((s) => s.undoStack.length > 0);

  return (
    <footer className="flex-shrink-0 bg-gradient-to-b from-[#0c2e22] to-[#08221a] border-t-2 border-gold-700 px-4 py-3 flex items-center justify-between gap-3 shadow-[0_-8px_20px_rgba(0,0,0,0.4)]">
      {/* Chip rack */}
      <div className="flex items-center gap-2">
        {CHIP_VALUES.map((v) => (
          <ChipButton key={v} value={v} selected={selectedChip === v} onSelect={selectChip} disabled={bankroll < v} />
        ))}
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2">
        <ActionButton
          onClick={() => { playButtonSound(); undoLastBet(); }}
          disabled={!canUndo || isRolling}
          color="amber"
          label="Undo"
        />
        <ActionButton
          onClick={() => { playButtonSound(); clearAllBets(); }}
          disabled={!hasBets || isRolling}
          color="rose"
          label="Clear"
        />
        <ActionButton
          onClick={() => { playButtonSound(); repeatLastBets(); }}
          disabled={!lastRoundBets || isRolling}
          color="indigo"
          label="Repeat"
        />
        <motion.button
          whileTap={{ scale: 0.95 }}
          whileHover={{ scale: 1.03 }}
          onClick={() => { playDiceSound(); void roll(); }}
          disabled={isRolling || !hasBets}
          className={[
            'px-6 py-3 rounded-xl font-display text-base sm:text-lg font-bold',
            'border-2',
            isRolling || !hasBets
              ? 'bg-gold-700/40 border-gold-700/40 text-gold-400/40 cursor-not-allowed'
              : 'bg-gradient-to-b from-gold-400 to-gold-600 border-gold-700 text-felt-900 shadow-gold-glow hover:from-gold-400 hover:to-gold-500',
          ].join(' ')}
        >
          ROLL
        </motion.button>
      </div>
    </footer>
  );
}

interface ChipButtonProps {
  value: ChipValue;
  selected: boolean;
  onSelect: (v: ChipValue | null) => void;
  disabled?: boolean;
}

function ChipButton({ value, selected, onSelect, disabled }: ChipButtonProps) {
  return (
    <button
      onClick={() => {
        // Selecting a chip from the rack uses the synth chip-select tick
        // (distinct from the chip.mp3 sample that plays when chips are
        // actually placed on a bet spot).
        if (!selected) playChipSelectSound();
        onSelect(value);
      }}
      disabled={disabled}
      draggable={!disabled}
      onDragStart={(e) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        setDragPayload(e, { kind: 'rack', value });
        // The browser snapshots the live element at the END of dragstart for
        // its default drag image. The selected chip has a gold ring + upward
        // lift; if we strip those classes synchronously here, the snapshot
        // captures the chip without the selection effects. Restore on the
        // next tick so the visible chip stays selected.
        const chipEl = (e.currentTarget as HTMLElement).querySelector(
          ':scope > div',
        ) as HTMLElement | null;
        const SELECTED_CLASSES = ['ring-4', 'ring-gold-400/80', '-translate-y-1'];
        const removed = SELECTED_CLASSES.filter((c) => chipEl?.classList.contains(c));
        if (chipEl && removed.length > 0) {
          for (const c of removed) chipEl.classList.remove(c);
          setTimeout(() => {
            for (const c of removed) chipEl.classList.add(c);
          }, 0);
        }
      }}
      className={[
        'transition-transform cursor-grab active:cursor-grabbing',
        disabled ? 'opacity-40 cursor-not-allowed grayscale' : 'hover:-translate-y-1',
      ].join(' ')}
      aria-label={`Select $${value} chip`}
    >
      <Chip value={value} size={48} selected={selected} />
    </button>
  );
}

interface ActionButtonProps {
  onClick: () => void;
  disabled: boolean;
  color: 'rose' | 'indigo' | 'amber';
  label: string;
}

function ActionButton({ onClick, disabled, color, label }: ActionButtonProps) {
  const palette: Record<typeof color, string> = {
    rose: 'bg-rose-800/80 hover:bg-rose-700 border-rose-600',
    indigo: 'bg-indigo-800/80 hover:bg-indigo-700 border-indigo-600',
    amber: 'bg-amber-700/80 hover:bg-amber-600 border-amber-500',
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={[
        'px-4 py-2 rounded-md text-white font-display tracking-wider text-sm border',
        disabled ? 'opacity-40 cursor-not-allowed bg-gray-700/40 border-gray-700' : palette[color],
      ].join(' ')}
    >
      {label}
    </button>
  );
}
