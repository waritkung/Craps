// The "ON / OFF" puck shown at the table indicating the current point.
//
// Two animations fire on phase change:
//   1. POSITION  — the puck slides between its old cell (point number when
//      it was ON, or the DC slot when OFF) and its new cell. This is
//      handled automatically by framer-motion's `layoutId` shared-element
//      transition: both the old and the new conditional render of <Puck>
//      use the same `layoutId="craps-puck"`, so the library tracks the
//      single logical puck across mounts and tweens its position.
//   2. FLIP      — the puck rotates 180° around its vertical axis to
//      reveal the opposite face (ON or OFF). The inner element uses CSS
//      `transform-style: preserve-3d` and two `backface-visibility:
//      hidden` faces (one ON, one OFF rotated 180°) so the player sees a
//      real coin-flip rather than a content swap. The flip is restarted
//      on every phase change because the `<Puck>` instance unmounts and
//      a fresh one mounts; `initial`/`animate` always carry the new
//      instance through a 180° rotation.

import { motion } from 'framer-motion';
import type { GamePhase, PointNumber } from '../engine/types';

interface PuckProps {
  phase: GamePhase;
  point: PointNumber | null;
}

const SIZE = 40;
const FLIP_DURATION = 0.55;

export function Puck({ phase, point }: PuckProps) {
  const on = phase === 'point' && point != null;
  // Each fresh <Puck> instance carries through a 180° flip on mount: its
  // starting rotation is the opposite face, ending on the new face.
  const flipFrom = on ? 180 : 0;
  const flipTo = on ? 0 : 180;

  return (
    <motion.div
      layoutId="craps-puck"
      transition={{ layout: { duration: FLIP_DURATION, ease: [0.45, 0, 0.2, 1] } }}
      className="relative select-none"
      style={{ width: SIZE, height: SIZE, perspective: 600 }}
    >
      <motion.div
        initial={{ rotateY: flipFrom }}
        animate={{ rotateY: flipTo }}
        transition={{ duration: FLIP_DURATION, ease: [0.45, 0, 0.2, 1] }}
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d' }}
      >
        {/* Front face — ON (visible while rotateY is near 0°). */}
        <PuckFace text="ON" fontSize={17} variant="on" />
        {/* Back face — OFF (rotated 180° so it shows when the puck has
            flipped halfway). */}
        <PuckFace text="OFF" fontSize={14} variant="off" backFace />
      </motion.div>
    </motion.div>
  );
}

function PuckFace({
  text,
  fontSize,
  variant,
  backFace = false,
}: {
  text: string;
  fontSize: number;
  variant: 'on' | 'off';
  backFace?: boolean;
}) {
  const isOn = variant === 'on';
  return (
    <div
      className="absolute inset-0 rounded-full flex items-center justify-center"
      style={{
        // `backfaceVisibility: hidden` plus the 180° rotation on the back
        // face means only one face is visible at any given rotation —
        // exactly like flipping a real disk.
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        transform: backFace ? 'rotateY(180deg)' : undefined,
        background: isOn
          ? 'radial-gradient(circle at 30% 30%, #ffffff, #ddd 70%, #888 100%)'
          : 'radial-gradient(circle at 30% 30%, #2a2a2a, #1a1a1a 70%, #060606 100%)',
        boxShadow: isOn
          ? '0 0 0 2px #1a1a1a, 0 0 8px rgba(255,255,255,0.4)'
          : '0 0 0 2px #f5f5f0, 0 0 8px rgba(0,0,0,0.6)',
        color: isOn ? '#1a1a1a' : '#f5f5f0',
      }}
    >
      <span
        className="font-display font-extrabold leading-none"
        style={{ fontSize, letterSpacing: '-0.02em' }}
      >
        {text}
      </span>
    </div>
  );
}
