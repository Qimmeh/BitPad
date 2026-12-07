/* frontend/src/components/Canvas.tsx — Notability-style infinite-scroll canvas.
 *
 * Layout (matches Notability reference):
 *   • No visible chrome bar — top-left subtle back button, top-right invisible
 *     action buttons (undo / redo / share / more / AI).
 *   • FloatingToolkit docks to a fixed edge (top / right / bottom / left);
 *     dragging it to the middle bounces it back to its origin.
 *   • Infinite vertical scroll of A4 pages: when the last page has strokes,
 *     a fresh blank page appears below it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Stroke } from '@/types';
import { A4 } from '@/types';
import { createStroke, strokeBounds } from '@/lib/strokes';
import FloatingToolkit from '@/components/FloatingToolkit';

const PAGE_W = A4.width;
const PAGE_H = A4.height;
const PAGE_GAP = 24;          // vertical gap between pages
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
  const notes = useAppStore((s) => s.notes);
  const selectedStrokeIds = useAppStore((s) => s.selectedStrokeIds);
  const pushHistory = useAppStore((s) => s.pushHistory);
  const setSelectedStrokeIds = useAppStore((s) => s.setSelectedStrokeIds);
  const strokeStyle = useAppStore((s) => s.strokeStyle);
  const zoom = useAppStore((s) => s.zoom);
  const setZoom = useAppStore((s) => s.setZoom);

  /* ---------- infinite pages ---------- */
  const [pageCount, setPageCount] = useState(1);

  const pageHasStrokes = (pageIndex: number) => {
    /* A "page" is a vertical slice of the scrollable area. Strokes belong to
     * the page whose Y-range contains their points. For simplicity we treat
     * the whole note as one scrollable strip; a stroke is "on the last page"
     * if any of its points fall within the last page's band. */
    const strokes = activeStrokes();
    const pageTop = pageIndex * (PAGE_H + PAGE_GAP);
    const pageBottom = pageTop + PAGE_H;
    return strokes.some((s) =>
      s.points.some((p) => p.y >= pageTop && p.y <= pageBottom)
    );
  };

  const activeStrokes = useCallback((): Stroke[] => {
    const { notes, activeNoteId: id } = useAppStore.getState();
    return notes.find((n) => n.id === id)?.strokes ?? [];
  }, [activeNoteId]);

  /* Add a new blank page when the user finishes drawing on the last page and
   * that page already has content. */
  const maybeAddPage = useCallback(() => {
    if (pageCount === 0) return;
    if (pageHasStrokes(pageCount - 1)) {
      setPageCount((n) => n + 1);
    }
  }, [pageCount, pageHasStrokes]);

  /* ---------- coordinate mapping (page-aware) ---------- */

  const pageForY = useCallback(
    (y: number): number => {
      const pitch = PAGE_H + PAGE_GAP;
      return Math.floor(Math.max(y, 0) / pitch);
    },
    []
  );

  const layout = useCallback(() => {
    const { w, h } = sizeRef.current;
    const baseScale = Math.max(
      0.05,
      Math.min((w - PADDING * 2) / PAGE_W, (h - PADDING * 2) / PAGE_H)
    );
    const scale = baseScale * zoom;
    return { scale, offsetX: (w - PAGE_W * scale) / 2, offsetY: 0 };
  }, [activeNoteId, zoom]);

  const toPage = useCallback(
    (clientX: number, clientY: number): PagePoint & { page: number } => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const { scale, offsetX, offsetY } = layout();
      const cssX = ((clientX - rect.left) / rect.width) * sizeRef.current.w;
      const cssY = ((clientY - rect.top) / rect.height) * sizeRef.current.h;
      const pageY = cssY - offsetY;
      const page = pageForY(pageY);
      /* Store GLOBAL y (page units) so pageHasStrokes / paintStroke work for
       * any page index, not just page 0. Local y is derived on demand via p.page. */
      return {
        x: (cssX - offsetX) / scale,
        y: pageY / scale,
        page,
      };
    },
    [layout, pageForY]
  );

  const inPage = useCallback((p: PagePoint & { page: number }) => {
    const localY = p.y - p.page * (PAGE_H + PAGE_GAP);
    return p.x >= 0 && localY >= 0 && p.x <= PAGE_W && localY <= PAGE_H;
  }, [activeNoteId]);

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
      const dash = s.style === 'dotted'
        ? [Math.max(s.width / 2, 2), Math.max(s.width / 2, 2)]
        : [Math.max(s.width * 1.5, 6), Math.max(s.width * 0.75, 3)];
      ctx.setLineDash(dash);
      ctx.lineWidth = s.width;
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (s.style === 'pressure') {
      const total = s.points.length;
      for (let i = 0; i < total - 1; i++) {
        const t = i / Math.max(total - 1, 1);
        const width = s.width * (1 - t * 0.7);
        ctx.beginPath();
        ctx.lineWidth = width;
        ctx.moveTo(s.points[i].x, s.points[i].y);
        ctx.lineTo(s.points[i + 1].x, s.points[i + 1].y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = s.width;
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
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

    ctx.fillStyle = '#1f232b';   /* canvas background around pages — dark navy, matches image_ixcbd9xv */
    ctx.fillRect(0, 0, sizeRef.current.w, sizeRef.current.h);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#000000';   /* dark-mode paper — black */

    /* Draw each page band. */
    for (let i = 0; i < pageCount; i++) {
      const pageY = i * (PAGE_H + PAGE_GAP);
      ctx.fillRect(0, pageY, PAGE_W, PAGE_H);
    }
    ctx.shadowColor = 'transparent';
    ctx.restore();

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';   /* subtle white page border on black paper */
    ctx.lineWidth = 1 / scale;
    for (let i = 0; i < pageCount; i++) {
      const pageY = i * (PAGE_H + PAGE_GAP);
      ctx.strokeRect(0, pageY, PAGE_W, PAGE_H);
      ctx.strokeStyle = 'rgba(168,85,247,0.12)';   /* subtle violet inner margin */
      ctx.setLineDash([6 / scale, 6 / scale]);
      ctx.strokeRect(40, pageY + 40, PAGE_W - 80, PAGE_H - 80);
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    }

    for (const s of activeStrokes()) {
      paintStroke(ctx, s);
    }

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
  }, [activeStrokes, layout, pageCount, pageForY, selectedStrokeIds, tool]);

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
  }, [draw, activeNoteId, pageCount]);

  /* Track last known stroke length for the active note to detect undo/redo changes. */
  const [lastStrokeLength, setLastStrokeLength] = useState<number | null>(null);

  useEffect(() => {
    /* v5 subscribe: listener receives only current state; use getState() for prev. */
    const unsub = useAppStore.subscribe((state) => {
      const id = state.activeNoteId;
      const cur = id ? state.notes.find((n) => n.id === id)?.strokes.length ?? 0 : 0;
      if (cur !== lastStrokeLength) {
        setLastStrokeLength(cur);
        draw();
      }
    });
    return unsub;
  }, [draw, lastStrokeLength]);

  /* ---------- pinch-to-zoom (iPad / touch) ---------- */
  useEffect(() => {
    let initialDistance = 0;
    let initialZoom = 1;
    let isPinching = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        isPinching = true;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        initialDistance = Math.hypot(dx, dy);
        initialZoom = zoom;
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPinching || e.touches.length !== 2) return;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDistance = Math.hypot(dx, dy);
      if (initialDistance > 0) {
        const scale = currentDistance / initialDistance;
        const next = Math.max(0.25, Math.min(4, initialZoom * scale));
        if (next !== zoom) setZoom(next);
      }
      e.preventDefault();
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) isPinching = false;
    };

    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [zoom, setZoom]);

  /* ---------- pointer handlers ---------- */

  const startStroke = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      console.log('[Canvas] pointerDown:', e.clientX, e.clientY, 'tool:', tool);
      if (e.button !== 0) return;
      const p = toPage(e.clientX, e.clientY);

      /* Hand tool — pan the canvas instead of drawing */
      if (tool === 'hand') {
        drawingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        panRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: boxRef.current?.scrollLeft ?? 0,
          scrollTop: boxRef.current?.scrollTop ?? 0,
        };
        e.currentTarget.style.cursor = 'grabbing';
        return;
      }

      if (!inPage(p)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drawingRef.current = true;

      if (tool === 'lasso') {
        lassoRef.current = [{ x: p.x, y: p.y }];
        draw();
        return;
      }
      if (tool === 'eraser') {
        eraseAt(p);
        return;
      }
      const width = tool === 'highlighter' ? HIGHLIGHTER_WIDTH : penWidth;
      const stroke = createStroke(penColor, width, [{ x: p.x, y: p.y }], strokeStyle);
      activeStrokeRef.current = stroke;
      useAppStore.getState().addStroke(stroke);
      draw();
    },
    [draw, inPage, penColor, penWidth, toPage, tool, strokeStyle]
  );

  const eraseAt = useCallback((p: PagePoint & { page: number }) => {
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

      /* Hand tool — pan by scrolling the container */
      if (tool === 'hand' && panRef.current) {
        const box = boxRef.current;
        if (!box) return;
        const dx = e.clientX - panRef.current.startX;
        const dy = e.clientY - panRef.current.startY;
        box.scrollLeft = panRef.current.scrollLeft - dx;
        box.scrollTop = panRef.current.scrollTop - dy;
        return;
      }

      const p = toPage(e.clientX, e.clientY);
      if (tool === 'lasso') {
        lassoRef.current.push({ x: p.x, y: p.y });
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
      pts.push({ x: p.x, y: p.y });
      useAppStore.getState().replaceStroke(activeStrokeRef.current.id, {
        ...activeStrokeRef.current,
      });
      draw();
    },
    [draw, eraseAt, toPage, tool]
  );

  const endStroke = useCallback(() => {
    console.log('[Canvas] pointerUp, drawing was:', drawingRef.current);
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
    if (tool !== 'lasso' && tool !== 'hand') {
      void pushHistory(activeStrokes());
      maybeAddPage();
    }
    draw();
  }, [activeStrokes, draw, setSelectedStrokeIds, tool, pushHistory, maybeAddPage]);

  /* ---------- hand tool pan state ---------- */
  const panRef = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number } | null>(null);

  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 1500);
  };

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, position: 'relative' }}>
      {/* Top-left: glass back button (invisible chrome) */}
      <button
        onClick={() => useAppStore.getState().setActiveNote(null)}
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          zIndex: 60,
          width: 34,
          height: 34,
          borderRadius: 10,
          background: 'rgba(18, 18, 20, 0.6)',
          backdropFilter: 'blur(12px) saturate(180%)',
          WebkitBackdropFilter: 'blur(12px) saturate(180%)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          color: 'var(--text-muted)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 14,
          boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
        }}
        title="Back"
      >
        ←
      </button>

      {/* Top-right: glass action bar (undo / redo / share / more / AI) */}
      <div
        style={{
          position: 'absolute',
          top: 10,
          right: 10,
          zIndex: 60,
          display: 'flex',
          gap: 6,
          background: 'rgba(18, 18, 20, 0.6)',
          backdropFilter: 'blur(12px) saturate(180%)',
          WebkitBackdropFilter: 'blur(12px) saturate(180%)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: 10,
          padding: '4px 6px',
          boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
        }}
      >
        <button
          onClick={() => {
            undo();
            draw();
          }}
          title="Undo"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          ↩
        </button>
        <button
          onClick={() => {
            redo();
            draw();
          }}
          title="Redo"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          ↪
        </button>
        <button
          onClick={() => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const link = document.createElement('a');
            link.download = `${(notes.find((n) => n.id === activeNoteId)?.title || 'note').replace(/[^a-z0-9_-]/gi, '_')}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
            showToast('PNG exported');
          }}
          title="Share (export PNG)"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          ⤢
        </button>
        <button
          onClick={() => {
            const note = notes.find((n) => n.id === activeNoteId);
            if (!note) return;
            const data = new Blob([JSON.stringify({ title: note.title, strokes: note.strokes }, null, 2)], { type: 'application/json' });
            const link = document.createElement('a');
            link.download = `${note.title.replace(/[^a-z0-9_-]/gi, '_')}.json`;
            link.href = URL.createObjectURL(data);
            link.click();
            showToast('JSON exported');
          }}
          title="More (export JSON)"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          ⋯
        </button>
        <button
          onClick={() => {
            showToast('AI tools coming soon');
          }}
          title="AI tools"
          style={{
            width: 30,
            height: 30,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            color: 'var(--border-focus)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
          }}
        >
          ✨
        </button>
      </div>


      {/* Floating toolkit — docks to fixed edges only (viewport-fixed, outside scroll) */}
      <FloatingToolkit />

      {/* Page viewport — infinite vertical scroll of A4 pages */}
      <div
        ref={boxRef}
        style={{
          flex: 1,
          position: 'relative',
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          className="no-drag"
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

      {/* Footer: zoom % · page · strokes · fit button */}
      <div
        style={{
          position: 'absolute',
          bottom: 10,
          left: 0,
          right: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 16px',
          zIndex: 60,
          background: 'rgba(18, 18, 20, 0.6)',
          backdropFilter: 'blur(12px) saturate(180%)',
          WebkitBackdropFilter: 'blur(12px) saturate(180%)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: 10,
          boxShadow: '0 8px 32px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 11,
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-pixel)',
            fontWeight: 700,
          }}
        >
          <span>Zoom {Math.round(zoom * 100)}%</span>
          <span>·</span>
          <span>Page {activeStrokes().length > 0 ? pageCount : 1}</span>
          <span>·</span>
          <span>{activeStrokes().length} strokes</span>
        </div>
        <button
          onClick={() => setZoom(1)}
          title="Fit page to screen"
          style={{
            width: 64,
            height: 28,
            borderRadius: 6,
            background: zoom === 1 ? 'rgba(168, 85, 247, 0.2)' : 'transparent',
            border: zoom === 1 ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
            color: zoom === 1 ? 'var(--border-focus)' : 'var(--text-muted)',
            cursor: 'pointer',
            fontSize: 10,
            fontFamily: 'var(--font-pixel)',
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          Fit page
        </button>
      </div>

      {toast && (
        <div
          style={{
            position: 'absolute',
            top: 50,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 14px',
            borderRadius: 8,
            background: 'rgba(0, 0, 0, 0.8)',
            color: '#fff',
            fontSize: 12,
            fontFamily: 'var(--font-pixel)',
            fontWeight: 700,
            border: '1px solid rgba(255,255,255,0.3)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            zIndex: 100,
            pointerEvents: 'none',
            animation: 'bounceIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          {toast}
        </div>
      )}
     </div>
   );
 };
