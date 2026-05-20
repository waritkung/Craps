// Tiny die rendered as inline SVG. Used inline with text (e.g. "BAR [die-6][die-6]").

import type { DieFace } from '../engine/types';

interface MiniDieProps {
  face: DieFace;
  size?: number;
  /** Color of the die body. */
  body?: string;
  /** Color of the pips. */
  pip?: string;
}

export function MiniDie({ face, size = 16, body = '#dc2626', pip = '#ffffff' }: MiniDieProps) {
  const positions = pipPositions(face);
  // Pip coordinates within a 24x24 viewBox
  const pipCoords: Array<[number, number]> = [
    [6, 6], [12, 6], [18, 6],
    [6, 12], [12, 12], [18, 12],
    [6, 18], [12, 18], [18, 18],
  ];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
      aria-label={`die showing ${face}`}
    >
      <rect
        x="1.5"
        y="1.5"
        width="21"
        height="21"
        rx="4"
        ry="4"
        fill={body}
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="1"
      />
      {positions.map((show, i) =>
        show ? <circle key={i} cx={pipCoords[i][0]} cy={pipCoords[i][1]} r="2" fill={pip} /> : null,
      )}
    </svg>
  );
}

function pipPositions(face: DieFace): boolean[] {
  switch (face) {
    case 1: return [false, false, false, false, true, false, false, false, false];
    case 2: return [true, false, false, false, false, false, false, false, true];
    case 3: return [true, false, false, false, true, false, false, false, true];
    case 4: return [true, false, true, false, false, false, true, false, true];
    case 5: return [true, false, true, false, true, false, true, false, true];
    case 6: return [true, false, true, true, false, true, true, false, true];
  }
}
