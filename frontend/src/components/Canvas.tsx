/* frontend/src/components/Canvas.tsx — Vector drawing canvas (fantasy glass theme) */
import { useCallback, useEffect, useRef } from 'react';
import { useStore } from 'zustand';
import { useAppStore } from '@/store/useAppStore';
import type { Stroke } from '@/types';
import { createStroke, strokeBounds } from '@/lib/strokes';

export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const lassoRef = useRef<{ x: number; y: number }[]>([]);
  const redrawRef = useRef<(() => void) | null>(null);

  /* Focused subscription: only re-render when tool or selection changes,
   * not on every stroke write. */
  const { tool, selectedStrokeIds } = useStore(useAppStore, (s) => ({
    tool: s.tool,
    selectedStrokeIds: s.selectedStrokeIds,
  }));

  const {
    penColor,
    penWidth,
    setStrokes,
    addStroke,
    replaceStroke,
    clearStrokes,
    setSelectedStrokeIds,
  } = useAppStore();

  function activeNoteStrokes() {
    const { notes, activeNoteId } = useAppStore.getState();
    return notes.find((n) => n.id === activeNoteId)?.strokes ?? [];
  }
  const strokes = activeNoteStrokes();
  strokesRef.current = strokes;

  /* Build the latest redraw fn and keep it in a ref so pointer handlers
   * always call the current version without depending on it in useEffect. */
  const buildRedraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return () => {};
    return () => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (const s of strokesRef.current) {
        if (s.points.length < 2) continue;
        drawStrokePath(ctx, s);
      }

      /* Lasso selection overlay while drawing */
      if (tool === 'lasso' && lassoRef.current.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'var(--border-focus)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(lassoRef.current[0].x, lassoRef.current[0].y);
        for (let i = 1; i < lassoRef.current.length; i++) {
          ctx.lineTo(lassoRef.current[i].x, lassoRef.current[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      /* Selected stroke glow rects */
      if (selectedStrokeIds.length > 0) {
        const selected = new Set(selectedStrokeIds);
        for (const s of strokesRef.current) {
          if (!selected.has(s.id) || s.points.length < 2) continue;
          const b = strokeBounds(s);
          ctx.save();
          ctx.strokeStyle = 'var(--border-focus)';
          ctx.lineWidth = 3;
          ctx.setLineDash([]);
          ctx.strokeRect(b.x - 4, b.y - 4, b.width + 8, b.height + 8);
          ctx.restore();
        }
      }
    };
  }, [tool, selectedStrokeIds]);

  /* Keep redrawRef.current in sync (read during render, stable ref). */
  const redraw = buildRedraw();
  redrawRef.current = redraw;

  function drawStrokePath(ctx: CanvasRenderingContext2D, s: Stroke) {
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    /* Highlighter: translucent overlay when width >= 6 */
    ctx.globalAlpha = s.width >= 6 ? 0.45 : 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /* Initial canvas setup. */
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
    redrawRef.current?.();
  }, []);

  useEffect(() => {
    /* Redraw when the strokes array reference changes (new stroke added). */
    redrawRef.current?.();
  }, [strokes]);

  const startStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (tool === 'lasso') {
        const rect = canvasRef.current!.getBoundingClientRect();
        lassoRef.current = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
        return;
      }
      if (tool === 'eraser') return;
      const rect = canvasRef.current!.getBoundingClientRect();
      const points = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
      const stroke = createStroke(penColor, penWidth, points);
      activeStrokeRef.current = stroke;
      addStroke(stroke);
      redrawRef.current?.();
    },
    [tool, penColor, penWidth, addStroke],
  );

  const drawStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (tool === 'lasso') {
        const rect = canvasRef.current!.getBoundingClientRect();
        lassoRef.current.push({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        redrawRef.current?.();
        return;
      }
      if (tool === 'eraser') {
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
          setSelectedStrokeIds([]);
        }
        redrawRef.current?.();
        return;
      }
      if (!activeStrokeRef.current) return;
      const rect = canvasRef.current!.getBoundingClientRect();
      activeStrokeRef.current.points.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      replaceStroke(activeStrokeRef.current.id, { ...activeStrokeRef.current });
      redrawRef.current?.();
    },
    [tool, penWidth, setStrokes, setSelectedStrokeIds, replaceStroke],
  );

  const endStroke = useCallback(() => {
    if (tool === 'lasso' && lassoRef.current.length > 2) {
      const pts = lassoRef.current;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const next = strokesRef.current
        .filter((s) => {
          const b = strokeBounds(s);
          return !(b.x > maxX || b.x + b.width < minX || b.y > maxY || b.y + b.height < minY);
        })
        .map((s) => s.id);
      setSelectedStrokeIds(next);
    }
    lassoRef.current = [];
    activeStrokeRef.current = null;
    redrawRef.current?.();
  }, [tool, setSelectedStrokeIds]);

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const { activeNoteId } = useAppStore.getState();
    const a = document.createElement('a');
    a.download = `bitpad-${(activeNoteId ?? 'note').slice(0, 8)}.png`;
    a.href = url;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  const clearCanvas = useCallback(() => {
    clearStrokes();
    setSelectedStrokeIds([]);
  }, [clearStrokes, setSelectedStrokeIds]);

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
      <canvas
        ref={canvasRef}
        style={{
          flex: 1,
          background: 'var(--canvas-bg)',
          border: '2px solid var(--border)',
          borderRadius: 4,
          cursor: tool === 'eraser' || tool === 'lasso' ? 'crosshair' : 'default',
          touchAction: 'none',
          imageRendering: 'pixelated',
        }}
        onPointerDown={startStroke}
        onPointerMove={drawStroke}
        onPointerUp={endStroke}
        onPointerLeave={endStroke}
      />
      <button
        onClick={clearCanvas}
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
        Clear
      </button>
      <button
        onClick={exportPng}
        style={{
          position: 'absolute',
          right: 10,
          bottom: 52,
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
