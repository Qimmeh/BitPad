/* frontend/src/components/Canvas.tsx — Vector drawing canvas (black & white pixel style) */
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

  /* Redraw everything from the stroke list on a black canvas. */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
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

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.download = `bitpad-${(activeNoteId ?? 'note').slice(0, 8)}.png`;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [activeNoteId]);

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
      <canvas
        ref={canvasRef}
        style={{
          flex: 1,
          background: 'var(--canvas-bg)',
          border: '2px solid var(--border)',
          borderRadius: 4,
          cursor: isErasing ? 'crosshair' : 'default',
          touchAction: 'none',
          imageRendering: 'pixelated',
        }}
        onPointerDown={startStroke}
        onPointerMove={drawStroke}
        onPointerUp={endStroke}
        onPointerLeave={endStroke}
      />
      <button
        onClick={exportPng}
        style={{
          position: 'absolute',
          right: 10,
          bottom: 10,
          padding: '6px 10px',
          borderRadius: 4,
          background: 'transparent',
          color: 'var(--pixel-yellow)',
          border: '2px solid var(--pixel-yellow)',
          fontSize: 11,
          fontWeight: 800,
          fontFamily: 'Courier New, monospace',
          cursor: 'pointer',
        }}
      >
        Export PNG
      </button>
    </div>
  );
}
