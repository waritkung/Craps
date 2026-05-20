// Sound effects.
//
// - `playWinSound` and `playChipSelectSound` are short Web Audio synth bursts
//   (no external assets — keeps the bundle tiny for ambient UI sounds).
// - `playChipSound`, `playDiceSound`, and `playButtonSound` use real mp3
//   samples bundled from `src/assets/sounds/`. Vite resolves the imports
//   to URLs at build time.
//
// All functions are safe to call repeatedly; failures (no audio API,
// suspended context, autoplay restrictions) silently no-op.

import buttonMp3 from './assets/sounds/button.mp3';
import chipMp3 from './assets/sounds/chip.mp3';
import diceRollMp3 from './assets/sounds/dice_roll.mp3';

// ---------------------------------------------------------------------------
// Web Audio synth (button + win)
// ---------------------------------------------------------------------------

let cachedContext: AudioContext | null = null;
function getContext(): AudioContext | null {
  if (cachedContext) return cachedContext;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    cachedContext = new Ctor();
    return cachedContext;
  } catch {
    return null;
  }
}

/**
 * Play a single oscillator burst with a quick attack + exponential decay.
 * Volume is the peak gain (0..1); duration is in seconds.
 */
function playTone(opts: {
  frequency: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  startOffset?: number;
}): void {
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const { frequency, duration, type = 'sine', volume = 0.08, startOffset = 0 } = opts;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.connect(gain);
  gain.connect(ctx.destination);

  const start = ctx.currentTime + startOffset;
  const end = start + duration;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.start(start);
  osc.stop(end + 0.02);
}

/** Soft synth click — used when selecting a chip from the rack. */
export function playChipSelectSound(): void {
  playTone({ frequency: 480, duration: 0.06, type: 'triangle', volume: 0.08 });
}

/** Two-note pleasant chime — won money. */
export function playWinSound(): void {
  // C5 → E5 → G5 — a short major triad arpeggio.
  playTone({ frequency: 523.25, duration: 0.18, type: 'sine', volume: 0.09 });
  playTone({ frequency: 659.25, duration: 0.18, type: 'sine', volume: 0.09, startOffset: 0.1 });
  playTone({ frequency: 783.99, duration: 0.22, type: 'sine', volume: 0.09, startOffset: 0.2 });
}

// ---------------------------------------------------------------------------
// Sample-based effects (chip + dice)
// ---------------------------------------------------------------------------

/**
 * Pool of preloaded HTMLAudioElement copies. A pool lets overlapping plays
 * (e.g. the player dropping several chips in quick succession) actually
 * overlap instead of one cancelling the next via `currentTime = 0`.
 */
function makePool(src: string, size: number, volume: number): {
  play: () => void;
} {
  const pool: HTMLAudioElement[] = [];
  for (let i = 0; i < size; i++) {
    const a = new Audio(src);
    a.preload = 'auto';
    a.volume = volume;
    pool.push(a);
  }
  let idx = 0;
  return {
    play() {
      try {
        const audio = pool[idx];
        idx = (idx + 1) % pool.length;
        // Reset the pooled clip so it always starts from the beginning.
        audio.currentTime = 0;
        void audio.play();
      } catch {
        /* no-op — autoplay denied, file failed to load, etc. */
      }
    },
  };
}

const chipPool = makePool(chipMp3, 4, 0.6);
const dicePool = makePool(diceRollMp3, 2, 0.7);
const buttonPool = makePool(buttonMp3, 3, 0.6);

/** Quick chip-clack — chip placement / drag-drop. */
export function playChipSound(): void {
  chipPool.play();
}

/** Dice clatter — sample played when ROLL fires. */
export function playDiceSound(): void {
  dicePool.play();
}

/** UI button click — Add Money, Cash Out, Undo, Clear, Repeat. */
export function playButtonSound(): void {
  buttonPool.play();
}
