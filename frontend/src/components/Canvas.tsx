/* frontend/src/components/Canvas.tsx — vector drawing canvas.
 *
 * Strokes live inside the active note (notes[].strokes) and are never
 * rasterized. The full stroke list is redrawn on every change so the drawing
 * stays editable and exportable to SVG/PDF.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Stroke } from '@/types';
import { createStroke } from '@/lib/strokes';

export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const {
    notes,
    activeNoteId,
    penColor,
    penWidth,
    isErasing,
    setStrokes,
    addStroke,
    replaceStroke,
  } = useAppStore();

  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);

  const strokes = notes.find((n) => n.id === activeNoteId)?.strokes ?? [];
  strokesRef.current = strokes;

  /* Redraw everything from the stroke list. */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokesRef.current) {
      if (s.points.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    redraw();
  }, [strokes, redraw]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctxRef.current = ctx;
    redraw();
  }, [redraw]);

  const startStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (isErasing) return;
      const rect = canvasRef.current!.getBoundingClientRect();
      const points = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
      const stroke = createStroke(penColor, penWidth, points);
      activeStrokeRef.current = stroke;
      addStroke(stroke);
      redraw();
    },
    [isErasing, penColor, penWidth, addStroke, redraw],
  );

  const drawStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (isErasing) {
        /* Erase: drop any stroke with a point within the brush radius */
        const rect = canvasRef.current!.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const radius = Math.max(penWidth, 2) * 3;
        const current = strokesRef.current;
        const next = current.filter((s) =>
          !s.points.some((p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y) < radius),
        );
        if (next.length !== current.length) {
          setStrokes(next);
        }
        return;
      }
      if (!activeStrokeRef.current) return;
      const rect = canvasRef.current!.getBoundingClientRect();
      activeStrokeRef.current.points.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      replaceStroke(activeStrokeRef.current.id, { ...activeStrokeRef.current });
      redraw();
    },
    [isErasing, penWidth, setStrokes, activeStrokeRef, replaceStroke, redraw],
  );

  const endStroke = useCallback(() => {
    activeStrokeRef.current = null;
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        flex: 1,
        background: '#F0E6D2',
        border: '2px solid #5A4A6A',
        borderRadius: 8,
        cursor: isErasing ? 'crosshair' : 'default',
        touchAction: 'none',
      }}
      onPointerDown={startStroke}
      onPointerMove={drawStroke}
      onPointerUp={endStroke}
      onPointerLeave={endStroke}
    />
  );
}
