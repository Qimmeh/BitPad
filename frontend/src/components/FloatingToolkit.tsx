/* frontend/src/components/FloatingToolkit.tsx — Notability-style floating toolbar.
 *
 * A draggable, dockable tool bar that sits on top of the canvas.
 *   • Default: docked at top center.
 *   • Drag it to any edge (top / bottom / left / right middle) to dock like the
 *     Windows taskbar; drag it away from an edge to float freely.
 *   • Holds the active tool, color, width, undo/redo, and export.
 *
 * The toolbar owns no canvas state directly — it talks through useAppStore so
 * the Canvas and the toolbar stay in sync.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { PALETTE } from '@/types';

type Dock = 'top' | 'bottom' | 'left' | 'right' | 'floating';

type ToolItem = {
  id: 'pen' | 'highlighter' | 'eraser' | 'lasso';
  icon: string;
  label: string;
};

const TOOLS: ToolItem[] = [
  { id: 'pen', icon: '✒️', label: 'Pen' },
  { id: 'highlighter', icon: '🖍️', label: 'Highlighter' },
  { id: 'eraser', icon: '🧽', label: 'Eraser' },
  { id: 'lasso', icon: '🔗', label: 'Lasso' },
];

const TOOLBAR_W = 46;   // width when docked vertically (left/right)
const DOCK_THRESHOLD = 40; // px from an edge to snap-dock
const FLOAT_MIN_W = 220; // min width when floating

/* Stroke style options — label glyphs for the toolbar buttons. */
const STROKE_STYLES: { id: 'uniform' | 'pressure' | 'dashed' | 'dotted'; label: string }[] = [
  { id: 'uniform', label: '—' },
  { id: 'pressure', label: '▰▱' },
  { id: 'dashed', label: '- -' },
  { id: 'dotted', label: '···' },
];

export default function FloatingToolkit() {
  const tool = useAppStore((s) => s.tool);
  const penColor = useAppStore((s) => s.penColor);
  const penWidth = useAppStore((s) => s.penWidth);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const setTool = useAppStore((s) => s.setTool);
  const setPen = useAppStore((s) => s.setPen);
  const setStrokeStyle = useAppStore((s) => s.setStrokeStyle);
  const strokeStyle = useAppStore((s) => s.strokeStyle);
  const clearStrokes = useAppStore((s) => s.clearStrokes);

  /* ---------- dock / float state ---------- */
  const [dock, setDock] = useState<Dock>('top');
  const [pos, setPos] = useState({ x: 0, y: 0 }); // used when floating
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0, screenX: 0, screenY: 0 });
  const dockRef = useRef<HTMLDivElement>(null);

  /* Compute the docked position for a given dock side. */
  const dockedPosition = useCallback((): { x: number; y: number } => {
    if (!dockRef.current) return { x: 0, y: 0 };
    const { innerWidth: W, innerHeight: H } = window;
    const el = dockRef.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;

    switch (dock) {
      case 'top':
        return { x: (W - w) / 2, y: 0 };
      case 'bottom':
        return { x: (W - w) / 2, y: H - h };
      case 'left':
        return { x: 0, y: (H - h) / 2 };
      case 'right':
        return { x: W - w, y: (H - h) / 2 };
      default:
        return pos;
    }
  }, [dock, pos]);

  /* Given a raw screen position, decide which edge (if any) it should snap to. */
  const snapToEdge = useCallback(
    (x: number, y: number, w: number, h: number): Dock => {
      const { innerWidth: W, innerHeight: H } = window;
      const leftDist = x;
      const rightDist = W - (x + w);
      const topDist = y;
      const bottomDist = H - (y + h);
      const min = Math.min(leftDist, rightDist, topDist, bottomDist);
      if (min > DOCK_THRESHOLD) return 'floating';
      if (min === topDist) return 'top';
      if (min === bottomDist) return 'bottom';
      if (min === leftDist) return 'left';
      return 'right';
    },
    []
  );

  /* ---------- drag handlers ---------- */
  const onDragStart = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      const client = 'touches' in e ? e.touches[0] : e;
      if (!dockRef.current) return;
      const rect = dockRef.current.getBoundingClientRect();
      dragStartRef.current = {
        x: rect.left,
        y: rect.top,
        screenX: client.clientX,
        screenY: client.clientY,
      };
      setIsDragging(true);
    },
    []
  );

  const onDragMove = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (!isDragging) return;
      const client = 'touches' in e ? e.touches[0] : e;
      const dx = client.clientX - dragStartRef.current.screenX;
      const dy = client.clientY - dragStartRef.current.screenY;
      setPos({ x: dragStartRef.current.x + dx, y: dragStartRef.current.y + dy });
      setDock('floating');
    },
    [isDragging]
  );

  const onDragEnd = useCallback(() => {
    if (!isDragging || !dockRef.current) {
      setIsDragging(false);
      return;
    }
    const rect = dockRef.current.getBoundingClientRect();
    const nextDock = snapToEdge(rect.left, rect.top, rect.width, rect.height);
    setDock(nextDock);
    if (nextDock !== 'floating') {
      setPos(dockedPosition());
    }
    setIsDragging(false);
  }, [isDragging, snapToEdge, dockedPosition]);

  /* Global mouse/touch move + end listeners (capture drags that leave the bar). */
  useEffect(() => {
    if (!isDragging) return;
    const move = (e: MouseEvent | TouchEvent) => onDragMove(e as MouseEvent);
    const end = () => {
      onDragEnd();
      window.removeEventListener('mousemove', move);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('touchend', end);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('mouseup', end);
    window.addEventListener('touchend', end);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('touchend', end);
    };
  }, [isDragging, onDragMove, onDragEnd]);

  /* Recompute docked position on resize so the bar stays centered. */
  useEffect(() => {
    const onResize = () => {
      if (dock !== 'floating') setPos(dockedPosition());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dock, dockedPosition]);

  /* ---------- layout ---------- */
  const isHorizontal = dock === 'top' || dock === 'bottom' || dock === 'floating';
  const style: React.CSSProperties = {
    position: 'fixed',
    zIndex: 50,
    display: 'flex',
    flexDirection: isHorizontal ? 'row' : 'column',
    alignItems: 'center',
    gap: 6,
    padding: '6px 8px',
    background: 'rgba(20, 18, 24, 0.85)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    border: '1px solid rgba(90, 74, 106, 0.45)',
    borderRadius: 10,
    boxShadow: '0 8px 32px rgba(0,0,0,0.45)',
    cursor: isDragging ? 'grabbing' : 'grab',
    touchAction: 'none',
    userSelect: 'none',
    ...(dock === 'floating'
      ? { left: pos.x, top: pos.y, minWidth: FLOAT_MIN_W }
      : dock === 'top'
        ? { left: pos.x, top: pos.y, width: 'auto' }
        : dock === 'bottom'
          ? { left: pos.x, top: pos.y, width: 'auto' }
          : dock === 'left'
            ? { left: pos.x, top: pos.y, height: 'auto' }
            : { left: pos.x, top: pos.y, height: 'auto' }),
  };

  const penWidthOptions =
    tool === 'highlighter' ? [18] : [2, 4, 6, 8];

  return (
    <div
      ref={dockRef}
      style={style}
      onMouseDown={onDragStart}
      onTouchStart={onDragStart}
    >
      {/* Drag handle (top / left edge depending on orientation) */}
      <div
        style={{
          width: isHorizontal ? 20 : 6,
          height: isHorizontal ? 6 : 20,
          background: 'rgba(255,255,255,0.25)',
          borderRadius: isHorizontal ? 3 : 2,
          marginBottom: isHorizontal ? 4 : 0,
          marginRight: !isHorizontal ? 4 : 0,
        }}
      />

      {/* Tool row */}
      <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
        {TOOLS.map((t) => {
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTool(t.id)}
              title={t.label}
              style={{
                width: isHorizontal ? 34 : TOOLBAR_W - 12,
                height: isHorizontal ? 34 : TOOLBAR_W - 12,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: isHorizontal ? 16 : 14,
                border: active
                  ? '2px solid var(--border-focus)'
                  : '1px solid rgba(255,255,255,0.25)',
                background: active
                  ? 'rgba(168, 85, 247, 0.2)'
                  : 'rgba(255,255,255,0.06)',
                color: active ? 'var(--border-focus)' : 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              {t.icon}
            </button>
          );
        })}
      </div>

      {/* Undo / Redo */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginLeft: 6 }}>
        <button
          onClick={undo}
          title="Undo"
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'transparent',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          ↩
        </button>
        <button
          onClick={redo}
          title="Redo"
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'transparent',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            fontSize: 14,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          ↪
        </button>
      </div>

      {/* Color dots */}
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', marginLeft: 8 }}>
        {PALETTE.map((c) => (
          <button
            key={c}
            onClick={() => setPen(c, penWidth)}
            title={c}
            style={{
              width: 20,
              height: 20,
              borderRadius: 50,
              background: c,
              border: penColor === c ? '2px solid #fff' : '1px solid rgba(0,0,0,0.35)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {penColor === c ? '✓' : null}
          </button>
        ))}
      </div>

      {/* Stroke style selector */}
      <div
        style={{
          display: 'flex',
          gap: 3,
          alignItems: 'center',
          marginLeft: 8,
          fontSize: 9,
          fontWeight: 700,
          fontFamily: 'Courier New, monospace',
          color: 'var(--text-muted)',
        }}
      >
        {STROKE_STYLES.map((s) => {
          const active = strokeStyle === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setStrokeStyle(s.id)}
              title={s.id}
              style={{
                width: 26,
                height: 20,
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 10,
                border: active
                  ? '2px solid var(--border-focus)'
                  : '1px solid rgba(255,255,255,0.25)',
                background: active
                  ? 'rgba(168, 85, 247, 0.2)'
                  : 'rgba(255,255,255,0.06)',
                color: active ? 'var(--border-focus)' : 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      {/* Width quick-toggle */}
      <button
        onClick={() => {
          const opts = penWidthOptions;
          const idx = opts.indexOf(penWidth);
          const next = opts[(idx + 1) % opts.length];
          setPen(penColor, next);
        }}
        title={`Width ${penWidth}`}
        style={{
          width: 28,
          height: 28,
          borderRadius: 6,
          border: '1px solid rgba(255,255,255,0.25)',
          background: 'rgba(255,255,255,0.06)',
          color: 'var(--text)',
          cursor: 'pointer',
          fontSize: 11,
          fontWeight: 700,
          fontFamily: 'Courier New, monospace',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 8,
        }}
      >
        {penWidth}
      </button>

      {/* Clear */}
      <button
        onClick={clearStrokes}
        title="Clear"
        style={{
          width: 28,
          height: 28,
          borderRadius: 6,
          border: '1px solid #FF4500',
          background: 'transparent',
          color: '#FF4500',
          cursor: 'pointer',
          fontSize: 14,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginLeft: 6,
        }}
      >
        ✕
      </button>
    </div>
  );
}
