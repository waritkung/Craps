// Lightweight drag-and-drop helpers built on HTML5 drag/drop.
// Two kinds of drags:
//   - kind:'rack'  — a fresh chip from the chip rack (carries its denomination)
//   - kind:'bet'   — an existing bet on a spot being moved/removed (carries the spot id)
//
// Drop targets:
//   - BetSpot: accepts both. From rack -> add chip; from bet -> move full bet.
//   - Anywhere else / no drop: the bet drag's onDragEnd sees dropEffect='none'
//     and removes the bet (refunding it).

import type { BetSpotId } from '../engine/types';
import type { ChipValue } from '../engine/chips';

export type DragPayload =
  | { kind: 'rack'; value: ChipValue }
  | { kind: 'bet'; spot: BetSpotId };

const MIME = 'application/x-craps-chip';

export function setDragPayload(e: React.DragEvent, payload: DragPayload): void {
  // Most browsers require some text/plain too, otherwise drag may not start.
  e.dataTransfer.setData(MIME, JSON.stringify(payload));
  e.dataTransfer.setData('text/plain', payload.kind);
  e.dataTransfer.effectAllowed = 'move';
}

export function readDragPayload(e: React.DragEvent): DragPayload | null {
  const raw = e.dataTransfer.getData(MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DragPayload;
  } catch {
    return null;
  }
}

/** Whether the dragover event carries one of our chip drags (used to allow drop). */
export function isOurDrag(e: React.DragEvent): boolean {
  return Array.from(e.dataTransfer.types).includes(MIME);
}
