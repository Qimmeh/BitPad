/* frontend/src/components/Canvas.tsx — Focused A4 note view (Notability-style).
 *
 * Layout matches the reference: single centered top toolbar, colour dots below,
 * right sidebar with undo/redo/share/more/layers, page-size badge bottom right.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Stroke } from '@/types';
import { A4 } from '@/types';
import { createStroke, strokeBounds } from '@/lib/strokes';
import FloatingToolkit from '@/components/FloatingToolkit';

const PAGE_W = A4.width;
const PAGE_H = A4.height;
const PADDING = 28;
const HIGHLIGHTER_WIDTH = 18;

type PagePoint = { x: number; y: number };

export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const drawingRef = useRef(false);
  const lassoRef = useRef<PagePoint[]>([]);
  const sizeRef = useRef({ w: 0, h: 0 });
  const redrawRef = useRef<() => void>(() => {});

  const tool = useAppStore((s) => s.tool);
  const penColor = useAppStore((s) => s.penColor);
  const penWidth = useAppStore((s) => s.penWidth);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const selectedStrokeIds = useAppStore((s) => s.selectedStrokeIds);
  const pushHistory = useAppStore((s) => s.pushHistory);
  const noteTitle = useAppStore(
    (s) => s.notes.find((n) => n.id === s.activeNoteId)?.title ?? ''
  );
  const setSelectedStrokeIds = useAppStore((s) => s.setSelectedStrokeIds);
  const strokeStyle = useAppStore((s) => s.strokeStyle);

  const activeStrokes = useCallback((): Stroke[] => {
    const { notes, activeNoteId: id } = useAppStore.getState();
    return notes.find((n) => n.id === id)?.strokes ?? [];
  }, []);

  /* ---------- coordinate mapping ---------- */

  const layout = useCallback(() => {
    const { w, h } = sizeRef.current;
    const scale = Math.max(
      0.05,
      Math.min((w - PADDING * 2) / PAGE_W, (h - PADDING * 2) / PAGE_H)
    );
    return {
      scale,
      offsetX: (w - PAGE_W * scale) / 2,
      offsetY: (h - PAGE_H * scale) / 2,
    };
  }, []);

  const toPage = useCallback(
    (clientX: number, clientY: number): PagePoint => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const { scale, offsetX, offsetY } = layout();
      const cssX = ((clientX - rect.left) / rect.width) * sizeRef.current.w;
      const cssY = ((clientY - rect.top) / rect.height) * sizeRef.current.h;
      return { x: (cssX - offsetX) / scale, y: (cssY - offsetY) / scale };
    },
    [layout]
  );

  const inPage = useCallback((p: PagePoint) => {
    return p.x >= 0 && p.y >= 0 && p.x <= PAGE_W && p.y <= PAGE_H;
  }, []);

  /* ---------- painting ---------- */

  const paintStroke = (ctx: CanvasRenderingContext2D, s: Stroke) => {
    if (s.points.length === 0) return;
    ctx.beginPath();
    if (s.points.length === 1) {
      ctx.arc(s.points[0].x, s.points[0].y, Math.max(s.width / 2, 0.6), 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
      return;
    }

    ctx.strokeStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = s.width >= HIGHLIGHTER_WIDTH ? 0.4 : 1;

    if (s.style === 'dashed' || s.style === 'dotted') {
      /* Dashed / dotted — use canvas line dash pattern. */
      const dash = s.style === 'dotted'
        ? [Math.max(s.width / 2, 2), Math.max(s.width / 2, 2)]
        : [Math.max(s.width * 1.5, 6), Math.max(s.width * 0.75, 3)];
      ctx.setLineDash(dash);
      ctx.lineWidth = s.width;
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (s.style === 'pressure') {
      /* Pressure — width fades from full at the start to 30% at the end,
       * drawn as short segments so each can have its own width. */
      const total = s.points.length;
      for (let i = 0; i < total - 1; i++) {
        const t = i / Math.max(total - 1, 1);
        const width = s.width * (1 - t * 0.7); /* 100% -> 30% */
        ctx.beginPath();
        ctx.lineWidth = width;
        ctx.moveTo(s.points[i].x, s.points[i].y);
        ctx.lineTo(s.points[i + 1].x, s.points[i + 1].y);
        ctx.stroke();
      }
    } else {
      /* Uniform — constant width solid line (default). */
      ctx.lineWidth = s.width;
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const { scale, offsetX, offsetY } = layout();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, sizeRef.current.w, sizeRef.current.h);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    ctx.shadowColor = 'transparent';
    ctx.restore();

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1 / scale;
    ctx.strokeRect(0, 0, PAGE_W, PAGE_H);

    ctx.strokeStyle = 'rgba(168,85,247,0.18)';
    ctx.setLineDash([6 / scale, 6 / scale]);
    ctx.strokeRect(40, 40, PAGE_W - 80, PAGE_H - 80);
    ctx.setLineDash([]);

    for (const s of activeStrokes()) paintStroke(ctx, s);

    if (tool === 'lasso' && lassoRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([8 / scale, 4 / scale]);
      ctx.beginPath();
      ctx.moveTo(lassoRef.current[0].x, lassoRef.current[0].y);
      for (let i = 1; i < lassoRef.current.length; i++) {
        ctx.lineTo(lassoRef.current[i].x, lassoRef.current[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (selectedStrokeIds.length > 0) {
      const selected = new Set(selectedStrokeIds);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2 / scale;
      for (const s of activeStrokes()) {
        if (!selected.has(s.id) || s.points.length === 0) continue;
        const b = strokeBounds(s);
        ctx.strokeRect(b.x - 6, b.y - 6, b.width + 12, b.height + 12);
      }
    }

    ctx.restore();
  }, [activeStrokes, layout, selectedStrokeIds, tool]);

  redrawRef.current = draw;

  /* ---------- sizing ---------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    ctxRef.current = canvas.getContext('2d');

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w === 0 || h === 0) return;
      sizeRef.current = { w, h };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      draw();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    window.addEventListener('resize', resize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw, activeNoteId]);

  useEffect(() => {
    const unsub = useAppStore.subscribe((state, prev) => {
      const cur = state.notes.find((n) => n.id === state.activeNoteId)?.strokes.length;
      const old = prev.notes.find((n) => n.id === prev.activeNoteId)?.strokes.length;
      if (cur !== old) draw();
    });
    return unsub;
  }, [draw]);

  /* ---------- pointer handlers ---------- */

  const startStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0) return;
      const p = toPage(e.clientX, e.clientY);
      if (!inPage(p)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drawingRef.current = true;

      if (tool === 'lasso') {
        lassoRef.current = [p];
        draw();
        return;
      }
      if (tool === 'eraser') {
        eraseAt(p);
        return;
      }
      const width = tool === 'highlighter' ? HIGHLIGHTER_WIDTH : penWidth;
      const stroke = createStroke(penColor, width, [p], strokeStyle);
      activeStrokeRef.current = stroke;
      useAppStore.getState().addStroke(stroke);
      draw();
    },
    [draw, inPage, penColor, penWidth, toPage, tool]
  );

  const eraseAt = useCallback((p: PagePoint) => {
    const state = useAppStore.getState();
    const strokes = activeStrokes();
    const radius = Math.max(state.penWidth, 2) * 3 + 6;
    const next = strokes.filter(
      (s) => !s.points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < radius)
    );
    if (next.length !== strokes.length) {
      state.setStrokes(next);
      state.setSelectedStrokeIds([]);
      draw();
      void pushHistory(next);
    }
  }, [activeStrokes, draw, pushHistory]);

  const moveStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current) return;
      const p = toPage(e.clientX, e.clientY);

      if (tool === 'lasso') {
        lassoRef.current.push(p);
        draw();
        return;
      }
      if (tool === 'eraser') {
        eraseAt(p);
        return;
      }
      if (!activeStrokeRef.current) return;
      const pts = activeStrokeRef.current.points;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.8) return;
      pts.push(p);
      useAppStore.getState().replaceStroke(activeStrokeRef.current.id, {
        ...activeStrokeRef.current,
      });
      draw();
    },
    [draw, eraseAt, toPage, tool]
  );

  const endStroke = useCallback(() => {
    drawingRef.current = false;
    if (tool === 'lasso' && lassoRef.current.length > 2) {
      const pts = lassoRef.current;
      const minX = Math.min(...pts.map((p) => p.x));
      const maxX = Math.max(...pts.map((p) => p.x));
      const minY = Math.min(...pts.map((p) => p.y));
      const maxY = Math.max(...pts.map((p) => p.y));
      const ids = activeStrokes()
        .filter((s) => {
          const b = strokeBounds(s);
          return !(
            b.x > maxX ||
            b.x + b.width < minX ||
            b.y > maxY ||
            b.y + b.height < minY
          );
        })
        .map((s) => s.id);
      setSelectedStrokeIds(ids);
    }
    lassoRef.current = [];
    activeStrokeRef.current = null;
    if (tool !== 'lasso') {
      void pushHistory(activeStrokes());
    }
    draw();
  }, [activeStrokes, draw, setSelectedStrokeIds, tool, pushHistory]);

  /* ---------- page actions ---------- */

  const exportPng = useCallback(() => {
    const out = document.createElement('canvas');
    out.width = PAGE_W;
    out.height = PAGE_H;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    for (const s of activeStrokes()) paintStroke(ctx, s);
    const a = document.createElement('a');
    a.download = `bitpad-${(noteTitle || 'note').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    a.href = out.toDataURL('image/png');
    a.click();
  }, [activeStrokes, noteTitle]);

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg)', minHeight: 0 }}>
      <header
        style={{
          height: 60,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface)',
        }}
      >
        {/* Back arrow */}
        <button
          className="btn"
          style={{ width: 34, height: 34, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, padding: 0, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          title="Back"
        >
          ←
        </button>

        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: 'var(--text-muted)', maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {noteTitle || 'Untitled'}
        </div>

        <div style={{ flex: 1 }} />

        {/* Right sidebar actions: export + more */}
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className="btn"
            onClick={exportPng}
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--pixel-yellow)',
              cursor: 'pointer',
              fontSize: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Share/Export"
          >
            ⬇
          </button>
          <button
            className="btn"
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="More"
          >
            ⋮
          </button>
          <button
            className="btn"
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              border: '1px solid var(--border)',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Layers"
          >
            ☰
          </button>
        </div>
      </header>

      {/* Floating toolkit — docks to edges, draggable like the Windows taskbar */}
      <FloatingToolkit />

      {/* Page viewport */}
      <div
        ref={boxRef}
        style={{ flex: 1, position: 'relative', minHeight: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            touchAction: 'none',
            cursor: tool === 'eraser' ? 'cell' : tool === 'lasso' ? 'crosshair' : 'crosshair',
          }}
          onPointerDown={startStroke}
          onPointerMove={moveStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          onPointerLeave={endStroke}
        />
      </div>

      {/* Bottom-right page size badge */ }
      <div style={{ position: 'absolute', right: 18, bottom: 18, zIndex: 20 }}>
        <div style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.2)', color: '#fff', fontSize: 11, fontFamily: 'var(--font-ui)', fontWeight: 600 }}>
          A4 · 210 × 297 mm
        </div>
      </div>
    </div>
  );
}
