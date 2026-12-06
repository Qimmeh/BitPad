/* frontend/src/lib/strokes.ts — vector stroke utilities (pure, no DOM) */
import type { Stroke } from '@/types';

export function newStrokeId() {
  return crypto.randomUUID?.() || Math.random().toString(36).slice(2);
}

export function createStroke(
  color: string,
  width: number,
  points: { x: number; y: number }[],
  style: Stroke['style'] = 'uniform',
): Stroke {
  return { id: newStrokeId(), color, width, points, style };
}

export function strokeBounds(s: Stroke) {
  if (!s.points.length) return { x: 0, y: 0, width: 0, height: 0 };
  const xs = s.points.map((p: { x: number; y: number }) => p.x);
  const ys = s.points.map((p: { x: number; y: number }) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function cloneStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map((s) => ({ ...s, points: [...s.points] }));
}

export function mergeStrokes(a: Stroke[], b: Stroke[]): Stroke[] {
  const byId = new Map<string, Stroke>();
  for (const s of [...a, ...b]) {
    if (!byId.has(s.id) || s.points.length > byId.get(s.id)!.points.length) {
      byId.set(s.id, s);
    }
  }
  return Array.from(byId.values());
}
