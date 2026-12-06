/* frontend/src/components/FloatingToolkit.tsx — Notability-style two-layer toolkit.
 *
 * Layer 1 (top strip): pick the tool (pen / highlighter / eraser / lasso).
 * Layer 2 (slides out below): customize the chosen tool — colour dots, width
 * slider, stroke-style selector.
 *
 * Docking: the toolkit only ever sits at a fixed edge (top / right / bottom /
 * left). Dragging it to the middle of the screen makes it bounce back to its
 * origin dock instead of floating freely.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { PALETTE } from '@/types';

type Dock = 'top' | 'bottom' | 'left' | 'right';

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

const TOOLBAR_W = 44;   // width of layer 1 strip (vertical dock)
const DOCK_THRESHOLD = 45; // px from an edge to snap-dock
const BOUNCE_MS = 220;   // bounce-back animation duration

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
  const strokeStyle = useAppStore((s) => s.strokeStyle);
  const setTool = useAppStore((s) => s.setTool);
  const setPen = useAppStore((s) => s.setPen);
  const setStrokeStyle = useAppStore((s) => s.setStrokeStyle);
  const clearStrokes = useAppStore((s) => s.clearStrokes);

  /* ---------- dock / float state ---------- */
  const [dock, setDock] = useState<Dock>('top');
  /* `pos` is the on-screen location while dragging / floating. */
  const [pos, setPos] = useState({ x: 0, y: 0 });
  /* `origin` is the last good docked position (where we bounce back to). */
  const [origin, setOrigin] = useState({ x: 0, y: 0, dock: 'top' as Dock });
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0, screenX: 0, screenY: 0 });
  const dockRef = useRef<HTMLDivElement>(null);

  /* Docked position for a given dock side, measured from the element box. */
  const dockedPosition = useCallback((): { x: number; y: number } => {
    if (!dockRef.current) return { x: 0, y: 0 };
    const { innerWidth: W, innerHeight: H } = window;
    const el = dockRef.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const pad = 12;

    switch (dock) {
      case 'top':
        return { x: (W - w) / 2, y: pad };
      case 'bottom':
        return { x: (W - w) / 2, y: H - h - pad };
      case 'left':
        return { x: pad, y: (H - h) / 2 };
      case 'right':
        return { x: W - w - pad, y: (H - h) / 2 };
    }
  }, [dock]);

  /* Decide which edge (if any) a release position is closest to. */
  const nearestEdge = useCallback(
    (x: number, y: number, w: number, h: number): { dock: Dock; dist: number } | null => {
      const { innerWidth: W, innerHeight: H } = window;
      const leftDist = x;
      const rightDist = W - (x + w);
      const topDist = y;
      const bottomDist = H - (y + h);
      const cands: Array<{ dock: Dock; dist: number }> = [
        { dock: 'top', dist: topDist },
        { dock: 'bottom', dist: bottomDist },
        { dock: 'left', dist: leftDist },
        { dock: 'right', dist: rightDist },
      ];
      cands.sort((a, b) => a.dist - b.dist);
      const best = cands[0];
      if (!best || best.dist > DOCK_THRESHOLD) return null;
      return best;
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
    },
    [isDragging]
  );

  const onDragEnd = useCallback(() => {
    if (!isDragging || !dockRef.current) {
      setIsDragging(false);
      return;
    }
    const rect = dockRef.current.getBoundingClientRect();
    const edge = nearestEdge(rect.left, rect.top, rect.width, rect.height);

    if (edge) {
      /* Snap to the nearest edge. */
      setDock(edge.dock);
      setPos(dockedPosition());
      setOrigin({ x: pos.x, y: pos.y, dock: edge.dock });
    } else {
      /* Middle of screen — bounce back to origin. */
      setDock(origin.dock);
      bounceTo(origin);
    }
    setIsDragging(false);
  }, [isDragging, nearestEdge, dockedPosition, pos, origin]);

  /* Animate `pos` from current to `target` over BOUNCE_MS, then dock. */
  const bounceTo = useCallback((target: { x: number; y: number; dock: Dock }) => {
    const el = dockRef.current;
    if (!el) return;
    const start = { ...pos };
    const startTime = performance.now();
    const animate = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / BOUNCE_MS, 1);
      /* Ease-out quad. */
      const ease = 1 - (1 - t) * (1 - t);
      setPos({
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
      });
      if (t < 1) {
        requestAnimationFrame(animate);
      } else {
        setPos(dockedPosition());
      }
    };
    requestAnimationFrame(animate);
  }, [pos, dockedPosition]);

  /* Global move/end listeners so drags leaving the bar are still captured. */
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

  /* Keep docked position centered on resize. */
  useEffect(() => {
    const onResize = () => {
      if (!isDragging) setPos(dockedPosition());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isDragging, dockedPosition]);

  /* ---------- layout ---------- */
  const isHorizontal = dock === 'top' || dock === 'bottom';
  const showCustom = tool === 'pen' || tool === 'highlighter';

  const style: React.CSSProperties = {
    position: 'fixed',
    zIndex: 50,
    display: 'flex',
    flexDirection: isHorizontal ? 'column' : 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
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
    transition: isDragging ? 'none' : 'all 0.25s ease',
    ...(dock === 'top'
      ? { left: pos.x, top: pos.y, width: 'auto' }
      : dock === 'bottom'
        ? { left: pos.x, top: pos.y, width: 'auto' }
        : dock === 'left'
          ? { left: pos.x, top: pos.y, height: 'auto' }
          : { left: pos.x, top: pos.y, height: 'auto' }),
  };

  /* ---------- layer 1: tool picker ---------- */

  return (
    <div
      ref={dockRef}
      style={style}
      onMouseDown={onDragStart}
      onTouchStart={onDragStart}
    >
      {/* Drag handle */}
      <div
        style={{
          width: isHorizontal ? 22 : 6,
          height: isHorizontal ? 6 : 22,
          background: 'rgba(255,255,255,0.25)',
          borderRadius: isHorizontal ? 3 : 2,
          marginBottom: isHorizontal ? 6 : 0,
          marginRight: !isHorizontal ? 6 : 0,
        }}
      />

      {/* LAYER 1 — tool picker */}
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

      {/* LAYER 2 — customization panel (colour / width / style for chosen tool) */}
      {showCustom && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            marginTop: isHorizontal ? 6 : 0,
            marginLeft: !isHorizontal ? 6 : 0,
            padding: '6px 8px',
            background: 'rgba(20, 18, 24, 0.7)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: '1px solid rgba(90, 74, 106, 0.35)',
            borderRadius: 8,
          }}
        >
          {/* Colour dots */}
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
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

          {/* Width slider */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', fontFamily: 'Courier New, monospace' }}>
              <span>Width</span>
              <span>{penWidth}</span>
            </div>
            <input
              type="range"
              min="1"
              max="12"
              value={penWidth}
              onChange={(e) => setPen(penColor, Number(e.target.value))}
              style={{
                width: '100%',
                accentColor: 'var(--border-focus)',
                cursor: 'pointer',
              }}
            />
          </div>

          {/* Stroke style selector */}
          <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
            {STROKE_STYLES.map((s) => {
              const active = strokeStyle === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setStrokeStyle(s.id)}
                  title={s.id}
                  style={{
                    width: 24,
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
        </div>
      )}

      {/* Clear (always visible) */}
      <button
        onClick={clearStrokes}
        title="Clear"
        style={{
          marginTop: isHorizontal ? 6 : 0,
          marginLeft: !isHorizontal ? 6 : 0,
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
        }}
      >
        ✕
      </button>
    </div>
  );
}
