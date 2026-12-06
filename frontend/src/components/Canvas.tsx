/* frontend/src/components/Canvas.tsx — Focused A4 note view (Notability-style).
 *
 * No sidebars. Top bar: back arrow (left), tool + colour + width (center),
 * undo/redo/share (right). A4 page centred below.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Stroke } from '@/types';
import { A4 } from '@/types';
import { createStroke, strokeBounds } from '@/lib/strokes';

const PAGE_W = A4.width;
const PAGE_H = A4.height;
const PADDING = 28;
const PEN_WIDTHS = [2, 4, 6, 8];
const HIGHLIGHTER_WIDTH = 18;

type Tool = 'pen' | 'highlighter' | 'eraser' | 'lasso';

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'pen', label: 'Pen', icon: '🖊️' },
  { id: 'highlighter', label: 'Highlighter', icon: '🖍️' },
  { id: 'eraser', label: 'Eraser', icon: '🧽' },
  { id: 'lasso', label: 'Lasso', icon: '🔗' },
];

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
  const noteTitle = useAppStore(
    (s) => s.notes.find((n) => n.id === s.activeNoteId)?.title ?? ''
  );
  const updateNote = useAppStore((s) => s.updateNote);
  const setTool = useAppStore((s) => s.setTool);
  const setPen = useAppStore((s) => s.setPen);
  const setSelectedStrokeIds = useAppStore((s) => s.setSelectedStrokeIds);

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
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = s.width >= HIGHLIGHTER_WIDTH ? 0.4 : 1;
    ctx.stroke();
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

    ctx.fillStyle = '#1a1a20';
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
      const stroke = createStroke(penColor, width, [p]);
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
    }
  }, [activeStrokes, draw]);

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
    draw();
  }, [activeStrokes, draw, setSelectedStrokeIds, tool]);

  /* ---------- page actions ---------- */

  const clearPage = useCallback(() => {
    const state = useAppStore.getState();
    if (!state.activeNoteId) return;
    if (!window.confirm('Clear this page? This removes every stroke on the note.')) return;
    state.clearStrokes();
    state.setSelectedStrokeIds([]);
    draw();
  }, [draw]);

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

  const penWidthOptions = tool === 'highlighter' ? [HIGHLIGHTER_WIDTH] : PEN_WIDTHS;

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'var(--bg)', minHeight: 0 }}>
      {/* Top bar: back (left), tools (center), undo/redo/share (right) */}
      <header
        style={{
          height: 56,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '0 20px',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface)',
        }}
      >
        {/* Back */ }
        <button
          className="btn"
          style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, padding: 0 }}
          title="Back"
        >
          ←
        </button>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          {/* Note title */ }
          <input
            value={noteTitle}
            placeholder="Untitled Note"
            onChange={(e) => {
              if (!activeNoteId) return;
              updateNote(activeNoteId, { title: e.target.value });
            }}
            style={{
              background: 'transparent',
              border: '1px solid transparent',
              borderRadius: 6,
              color: 'var(--text)',
              fontSize: 15,
              fontWeight: 700,
              padding: '4px 8px',
              minWidth: 120,
              maxWidth: 260,
              fontFamily: 'var(--font-ui)',
              textAlign: 'center',
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
            onBlur={(e) => (e.currentTarget.style.borderColor = 'transparent')}
          />

          {/* Tool row */ }
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {TOOLS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                title={t.label}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  border: `1px solid ${tool === t.id ? 'var(--border-focus)' : 'var(--border)'}`,
                  background: tool === t.id ? 'var(--surface-lift)' : 'transparent',
                  color: 'var(--text)',
                  cursor: 'pointer',
                }}
              >
                {t.icon}
              </button>
            ))}
            <div style={{ width: 1, height: 24, background: 'var(--border)' }} />
            <button
              className="btn"
              onClick={() => setPen(penColor, penWidth)}
              style={{ width: 30, height: 30, borderRadius: 6, background: penColor, border: '1px solid #000', cursor: 'pointer' }}
            />
            <button
              className="btn"
              onClick={() => {
                const opts = penWidthOptions;
                const idx = opts.indexOf(penWidth);
                const next = opts[(idx + 1) % opts.length];
                setPen(penColor, next);
              }}
              style={{
                width: 30,
                height: 30,
                borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--surface-lift)',
                color: 'var(--text)',
                cursor: 'pointer',
                fontSize: 11,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {penWidth}
            </button>
          </div>
        </div>

        <div style={{ flex: 1 }} />

        {/* Right: undo/redo/share */ }
        <div style={{ display: 'flex', gap: 6 }}>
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
              fontSize: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Undo"
          >
            ↩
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
              fontSize: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Redo"
          >
            ↪
          </button>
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
            title="Export PNG"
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
        </div>
      </header>

      {/* Page viewport */ }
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

      {/* Status bar */ }
      <footer
        style={{
          height: 34,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 20px',
          borderTop: '1px solid var(--border)',
          background: 'var(--surface)',
          fontSize: 11,
          color: 'var(--text-muted)',
        }}
      >
        <span>A4 · 210 × 297 mm</span>
        <span style={{ color: 'var(--border)' }}>|</span>
        <span>{activeStrokes().length} strokes</span>
        {selectedStrokeIds.length > 0 && (
          <>
            <span style={{ color: 'var(--border)' }}>|</span>
            <span style={{ color: 'var(--border-focus)' }}>
              {selectedStrokeIds.length} selected
            </span>
          </>
        )}
        <div style={{ flex: 1 }} />
        <button className="btn" onClick={clearPage} style={{ padding: '4px 10px', fontSize: 11 }}>
          Clear page
        </button>
      </footer>
    </div>
  );
}
