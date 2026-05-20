// Two dice with rolling animation. When `rolling` is true, the dice spin and show
// random faces; when settled, they show the actual roll.

import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { DieFace, Roll } from '../engine/types';

interface DiceProps {
  roll: Roll | null;
  rolling: boolean;
  /** Size in px of each die (default 48 for the older centred-overlay use). */
  size?: number;
  /** Gap between the two dice in px. */
  gap?: number;
}

export function Dice({ roll, rolling, size = 48, gap = 12 }: DiceProps) {
  const [tumble, setTumble] = useState<Roll>([1, 1]);

  useEffect(() => {
    if (!rolling) return;
    const id = setInterval(() => {
      const r = (): DieFace => (Math.floor(Math.random() * 6) + 1) as DieFace;
      setTumble([r(), r()]);
    }, 70);
    return () => clearInterval(id);
  }, [rolling]);

  const display = rolling ? tumble : roll;

  return (
    <div className="flex items-center justify-center" style={{ gap }}>
      {(display ?? [null, null]).map((face, i) => (
        <DieView key={i} face={face} rolling={rolling} size={size} />
      ))}
    </div>
  );
}

interface DieViewProps {
  face: DieFace | null;
  rolling: boolean;
  size: number;
}

function DieView({ face, rolling, size }: DieViewProps) {
  // The whole die (red body + pips) is a single element, so when `rolling`
  // is true the `.dice-tumble` CSS keyframe spins the entire die rather than
  // just the pips inside a stationary body. CSS keyframes are used (rather
  // than framer-motion) because the parent <Dice> re-renders every ~70ms
  // while tumbling, which would restart a JS-driven `animate` prop's
  // rotation back at 0 before it could visibly progress.
  return (
    <div
      className={`relative flex items-center justify-center ${rolling ? 'dice-tumble' : ''}`}
      style={{
        width: size,
        height: size,
        // Diagonal gradient: bright top-left → mid red → deep red bottom-right.
        // Combined with the inset/outer shadows below this gives a "pillow"
        // 3D look — light hits from the upper-left, the lower-right is in
        // shadow, and the die seems to sit on the surface.
        background:
          'linear-gradient(145deg, #fb7373 0%, #ef4444 35%, #c1272a 70%, #8b1414 100%)',
        borderRadius: size * 0.18,
        boxShadow: [
          `0 ${size * 0.12}px ${size * 0.18}px rgba(0,0,0,0.55)`,
          `0 ${size * 0.04}px ${size * 0.06}px rgba(0,0,0,0.4)`,
          `inset ${size * 0.04}px ${size * 0.04}px ${size * 0.05}px rgba(255,255,255,0.45)`,
          `inset -${size * 0.04}px -${size * 0.06}px ${size * 0.08}px rgba(0,0,0,0.45)`,
          `inset 0 1px 0 rgba(255,255,255,0.55)`,
          `inset 0 -1px 0 rgba(0,0,0,0.4)`,
        ].join(', '),
      }}
    >
      <FaceLayer face={face} size={size} />
    </div>
  );
}

function FaceLayer({ face, size }: { face: DieFace | null; size: number }) {
  return (
    <AnimatePresence mode="popLayout">
      {face != null && (
        <motion.div
          key={face}
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.7, opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="absolute inset-0 grid grid-cols-3 grid-rows-3 gap-0.5"
          style={{ padding: size * 0.14 }}
        >
          {pipPositions(face).map((show, idx) =>
            show ? (
              <span
                key={idx}
                className="rounded-full"
                style={{
                  width: '100%',
                  height: '100%',
                  placeSelf: 'center',
                  // Slightly recessed pips: a radial gradient gives a tiny
                  // "indent" so the dots read as drilled holes filled with
                  // white, not flat painted-on circles.
                  background:
                    'radial-gradient(circle at 30% 30%, #ffffff 0%, #f5f5f0 55%, #c8c4b8 100%)',
                  boxShadow:
                    'inset 0 1px 1px rgba(0,0,0,0.45), 0 0 1px rgba(0,0,0,0.3)',
                }}
              />
            ) : (
              <span key={idx} />
            ),
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Returns 9 booleans indicating which 3x3 grid positions show a pip for the given face. */
function pipPositions(face: DieFace): boolean[] {
  // Grid index map:
  // 0 1 2
  // 3 4 5
  // 6 7 8
  switch (face) {
    case 1:
      return [false, false, false, false, true, false, false, false, false];
    case 2:
      return [true, false, false, false, false, false, false, false, true];
    case 3:
      return [true, false, false, false, true, false, false, false, true];
    case 4:
      return [true, false, true, false, false, false, true, false, true];
    case 5:
      return [true, false, true, false, true, false, true, false, true];
    case 6:
      return [true, false, true, true, false, true, true, false, true];
  }
}
