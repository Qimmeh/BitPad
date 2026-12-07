/* frontend/src/components/FloatingToolkit.tsx — Notability-style toolkit, exact layout.
 *
 * Row 1 (top): scrollable tool picker (pen / pencil / highlighter / eraser / lasso …)
 *   with a › arrow to page to more tools.
 * Row 2 (bottom): 7 distinct color dots | 3 size circles (visual sizes, no numbers)
 *   | ~ stroke-style button.
 *   Tapping a size preset opens a fine-tune slider below it: a line that grows from
 *   smallest (left) to biggest (right), with a bubble showing the current size.
 *   Auto-hides after 1.5s unless the user is actively adjusting it.
 *   Tapping ~ opens a line-style picker popup for 1.5s+.
 *
 * Docking behavior (matches Notability):
 *   • Long-press the drag handle for ~1s to pick the toolkit up.
 *   • While dragging, 4 slot indicators appear (top / right / bottom / left).
 *   • Release to snap to the nearest edge slot; dragging in the middle bounces back.
 * Rows are horizontally scrollable (finger scroll on iPad/phone, mouse wheel on desktop).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';

type Dock = 'top' | 'bottom' | 'left' | 'right';

type ToolItem = {
  id: 'pen' | 'pencil' | 'highlighter' | 'eraser' | 'lasso' | 'text' | 'shapes' | 'media';
  icon: string;
  label: string;
};

const TOOLS: ToolItem[] = [
  { id: 'pen', icon: '✒️', label: 'Pen' },
  { id: 'pencil', icon: '✏️', label: 'Pencil' },
  { id: 'highlighter', icon: '🖍️', label: 'Highlighter' },
  { id: 'eraser', icon: '🧽', label: 'Eraser' },
  { id: 'lasso', icon: '🔗', label: 'Lasso' },
  { id: 'text', icon: 'Tt', label: 'Text' },
  { id: 'shapes', icon: '⬜', label: 'Shapes' },
  { id: 'media', icon: '+', label: 'Media' },
];

const TOOLBAR_W = 44;   // width of layer 1 strip (vertical dock)
const DOCK_THRESHOLD = 70; // px from an edge to snap-dock
const BOUNCE_MS = 220;   // bounce-back animation duration
const LONG_PRESS_MS = 900; // hold time before the toolkit becomes movable
const POPUP_HIDE_MS = 1500; // popup auto-hide delay

/* 7 distinct colors — first is white for dark mode, rest are clearly different hues. */
const COLORS: string[] = [
  '#FFFFFF',  // white
  '#FF4500',  // orange-red
  '#FFA500',  // orange
  '#00CC66',  // emerald green
  '#4169E1',  // royal blue
  '#9932CC',  // dark orchid purple
  '#FF1493',  // deep pink
];

/* 3 visual size presets — small dot / medium circle / large circle (no numbers).
 * Diameters match Notability: clearly visible but not huge. */
const SIZE_PRESETS = [6, 10, 14];

type StrokeStyleId = 'uniform' | 'pressure' | 'dashed' | 'dotted';
const STROKE_STYLES: { id: StrokeStyleId; label: string }[] = [
  { id: 'uniform', label: '─' },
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
  const zoom = useAppStore((s) => s.zoom);
  const setZoom = useAppStore((s) => s.setZoom);

  /* ---------- dock / float state ---------- */
  const [dock, setDock] = useState<Dock>('top');
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [origin, setOrigin] = useState({ x: 0, y: 0, dock: 'top' as Dock });
  const [isDragging, setIsDragging] = useState(false);
  const [hoverSlot, setHoverSlot] = useState<Dock | null>(null);

  /* ---------- popups ---------- */
  const [showSizeSlider, setShowSizeSlider] = useState(false);
  const [sliderValue, setSliderValue] = useState(penWidth);
  const [isAdjusting, setIsAdjusting] = useState(false);

  const [showStylePicker, setShowStylePicker] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);

  /* Sync slider value when store width changes externally. */
  useEffect(() => {
    setSliderValue(penWidth);
  }, [penWidth]);

  /* Auto-hide popups after POPUP_HIDE_MS unless user is actively adjusting. */
  useEffect(() => {
    if (!showSizeSlider || isAdjusting) return;
    const t = setTimeout(() => setShowSizeSlider(false), POPUP_HIDE_MS);
    return () => clearTimeout(t);
  }, [showSizeSlider, isAdjusting]);

  useEffect(() => {
    if (!showStylePicker) return;
    const t = setTimeout(() => setShowStylePicker(false), POPUP_HIDE_MS + 500);
    return () => clearTimeout(t);
  }, [showStylePicker]);

  const handlePreset = (size: number) => {
    setPen(penColor, size);
    setSliderValue(size);
    setShowSizeSlider(true);
    setIsAdjusting(false);
  };

  const handleStyle = (id: StrokeStyleId) => {
    setStrokeStyle(id);
    setShowStylePicker(true);
  };

  /* ---------- drag state ---------- */
  const dragStartRef = useRef({ x: 0, y: 0, screenX: 0, screenY: 0 });
  const dockRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragReadyRef = useRef(false);

  /* Docked position for a given dock side. */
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

  /* Initialize toolkit at docked position on mount so it doesn't start at top-left corner. */
  useLayoutEffect(() => {
    setPos(dockedPosition());
  }, [dockedPosition]);

  /* Slot positions used to render the 4 indicators while dragging. */
  const slotPositions = useCallback((): { dock: Dock; x: number; y: number }[] => {
    if (!dockRef.current) return [];
    const { innerWidth: W, innerHeight: H } = window;
    const el = dockRef.current;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const pad = 12;
    return [
      { dock: 'top', x: (W - w) / 2, y: pad },
      { dock: 'bottom', x: (W - w) / 2, y: H - h - pad },
      { dock: 'left', x: pad, y: (H - h) / 2 },
      { dock: 'right', x: W - w - pad, y: (H - h) / 2 },
    ];
  }, []);

  /* Nearest edge slot given a screen position. */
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
  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    dragReadyRef.current = false;
  }, []);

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
      dragReadyRef.current = false;
      longPressTimerRef.current = setTimeout(() => {
        dragReadyRef.current = true;
        setIsDragging(true);
        setPos({ x: dragStartRef.current.x, y: dragStartRef.current.y });
      }, LONG_PRESS_MS);
    },
    []
  );

  const onDragMove = useCallback(
    (e: MouseEvent | TouchEvent) => {
      if (!dragReadyRef.current || !isDragging) return;
      const client = 'touches' in e ? e.touches[0] : e;
      const dx = client.clientX - dragStartRef.current.screenX;
      const dy = client.clientY - dragStartRef.current.screenY;
      setPos({ x: dragStartRef.current.x + dx, y: dragStartRef.current.y + dy });
    },
    [dragReadyRef.current, isDragging]
  );

  const onDragEnd = useCallback(() => {
    cancelLongPress();
    if (!isDragging || !dockRef.current) {
      setIsDragging(false);
      setHoverSlot(null);
      return;
    }
    const rect = dockRef.current.getBoundingClientRect();
    const edge = nearestEdge(rect.left, rect.top, rect.width, rect.height);

    if (edge) {
      setDock(edge.dock);
      setPos(dockedPosition());
      setOrigin({ x: pos.x, y: pos.y, dock: edge.dock });
    } else {
      setDock(origin.dock);
      bounceTo(origin);
    }
    setIsDragging(false);
    setHoverSlot(null);
  }, [cancelLongPress, isDragging, nearestEdge, dockedPosition, pos, origin]);

  /* Animate `pos` from current to `target` over BOUNCE_MS, then dock. */
  const bounceTo = useCallback((target: { x: number; y: number; dock: Dock }) => {
    const el = dockRef.current;
    if (!el) return;
    const start = { ...pos };
    const startTime = performance.now();
    const animate = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / BOUNCE_MS, 1);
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

  /* Global move/end listeners. */
  useEffect(() => {
    if (!dragReadyRef.current || !isDragging) return;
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
  }, [dragReadyRef.current, isDragging, onDragMove, onDragEnd]);

  /* Highlight the nearest slot while hovering during drag. */
  useEffect(() => {
    if (!isDragging || !dragReadyRef.current) {
      setHoverSlot(null);
      return;
    }
    if (!dockRef.current) return;
    const rect = dockRef.current.getBoundingClientRect();
    const slots = slotPositions();
    let best: { dock: Dock; dist: number } | null = null;
    for (const slot of slots) {
      const dist = Math.hypot(rect.left - slot.x, rect.top - slot.y);
      if (!best || dist < best.dist) best = { dock: slot.dock, dist };
    }
    if (best && best.dist < DOCK_THRESHOLD) setHoverSlot(best.dock);
    else setHoverSlot(null);
  }, [isDragging, dragReadyRef.current, slotPositions]);

  /* Keep docked position centered on resize. */
  useEffect(() => {
    const onResize = () => {
      if (!dragReadyRef.current || !isDragging) setPos(dockedPosition());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [isDragging, dockedPosition]);

  /* ---------- layout ---------- */
  const isHorizontal = dock === 'top' || dock === 'bottom';
  const rowGap = 5;

  const toolBtn = (t: ToolItem) => {
    const active = tool === t.id;
    return (
      <button
        key={t.id}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={() => setTool(t.id as 'pen' | 'highlighter' | 'eraser' | 'lasso')}
        title={t.label}
        style={{
          width: isHorizontal ? 36 : TOOLBAR_W - 10,
          height: isHorizontal ? 36 : TOOLBAR_W - 10,
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: isHorizontal ? 16 : 14,
          border: active ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
          background: active ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.06)',
          color: active ? 'var(--border-focus)' : 'var(--text-muted)',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        {t.icon}
      </button>
    );
  };

  const colorBtn = (c: string) => (
    <button
      key={c}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={() => setPen(c, penWidth)}
      title={c}
      style={{
        width: 22,
        height: 22,
        borderRadius: 50,
        background: c,
        border: penColor === c ? '2px solid #fff' : '1px solid rgba(0,0,0,0.35)',
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      {penColor === c ? '✓' : null}
    </button>
  );

  const sizeCircle = (size: number, index: number) => {
    /* Visual-only size circle: diameter grows with the preset value.
     * No numbers, no selection ring — matches Notability. */
    const diameter = size;
    return (
      <button
        key={index}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={() => handlePreset(size)}
        style={{
          width: diameter,
          height: diameter,
          borderRadius: 50,
          background: '#fff',
          border: '1px solid rgba(0,0,0,0.25)',
          boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
          cursor: 'pointer',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      />
    );
  };

  /* Vertical divider between sections. */
  const divider = () => (
    <div
      style={{
        width: 1,
        height: 24,
        background: 'rgba(255,255,255,0.2)',
        flexShrink: 0,
        margin: isHorizontal ? '0 4px' : '4px 0',
      }}
    />
  );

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

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    gap: rowGap,
    alignItems: 'center',
    overflowX: 'auto',
    WebkitOverflowScrolling: 'touch',
    scrollbarWidth: 'none',
    msOverflowStyle: 'none',
    padding: isHorizontal ? '2px 0' : '0 2px',
    flexShrink: 0,
  };

  return (
    <div ref={dockRef} style={style}>
      {/* Drag handle — long-press (~1s) to pick up, then drag to an edge slot */}
      <div
        style={{
          width: isHorizontal ? 22 : 6,
          height: isHorizontal ? 6 : 22,
          background: 'rgba(255,255,255,0.25)',
          borderRadius: isHorizontal ? 3 : 2,
          marginBottom: isHorizontal ? 6 : 0,
          marginRight: !isHorizontal ? 6 : 0,
        }}
        onMouseDown={onDragStart}
        onTouchStart={onDragStart}
        onMouseUp={cancelLongPress}
        onTouchEnd={cancelLongPress}
        onMouseLeave={cancelLongPress}
      />

      {/* ROW 1 — tool picker (scrollable, with › arrow for more tools) */}
      <div style={rowStyle}>
        {TOOLS.map(toolBtn)}
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => setShowMoreTools((prev) => !prev)}
          title="More tools"
          style={{
            width: isHorizontal ? 36 : TOOLBAR_W - 10,
            height: isHorizontal ? 36 : TOOLBAR_W - 10,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'rgba(255,255,255,0.06)',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ›
        </button>
      </div>

      {/* ROW 2 — colors | 3 size circles (visual) | ~ stroke style */}
      <div style={rowStyle}>
        {COLORS.map(colorBtn)}
        {divider()}
        {SIZE_PRESETS.map(sizeCircle)}
        {divider()}
        <button
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => setShowStylePicker(true)}
          title="Stroke style"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 16,
            border: strokeStyle === 'uniform' ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
            background: strokeStyle === 'uniform' ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.06)',
            color: strokeStyle === 'uniform' ? 'var(--border-focus)' : 'var(--text-muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          ~
        </button>
      </div>

      {/* Zoom controls — in / out / fit */}
      <div style={rowStyle}>
        <button
          onClick={() => setZoom(Math.max(0.25, zoom - 0.25))}
          title="Zoom out"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'rgba(255,255,255,0.06)',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          −
        </button>
        <button
          onClick={() => setZoom(Math.min(4, zoom + 0.25))}
          title="Zoom in"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            border: '1px solid rgba(255,255,255,0.25)',
            background: 'rgba(255,255,255,0.06)',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          +
        </button>
        <button
          onClick={() => setZoom(1)}
          title="Fit page"
          style={{
            width: 26,
            height: 26,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 12,
            border: zoom === 1 ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
            background: zoom === 1 ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.06)',
            color: zoom === 1 ? 'var(--border-focus)' : 'var(--text-muted)',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          1:1
        </button>
      </div>

      {/* Size slider popup — line growing left (smallest) to right (biggest) */}
      {showSizeSlider && (
        <div
          style={{
            position: 'absolute',
            top: isHorizontal ? 'calc(100% + 6px)' : '100%',
            left: isHorizontal ? 0 : 'calc(100% + 6px)',
            right: isHorizontal ? 0 : undefined,
            bottom: isHorizontal ? undefined : 0,
            background: 'rgba(20, 18, 24, 0.9)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: '1px solid rgba(90, 74, 106, 0.35)',
            borderRadius: 10,
            padding: '8px 10px',
            minWidth: isHorizontal ? '160px' : undefined,
            minHeight: isHorizontal ? undefined : '160px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
            zIndex: 51,
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 6, textAlign: 'center' }}>
            Size
          </div>
          <div
            style={{
              position: 'relative',
              height: 24,
              width: '100%',
              marginBottom: 8,
            }}
          >
            {/* Notability-style segmented size bar — colored left, gray right */}
            <div
              style={{
                display: 'flex',
                height: 4,
                borderRadius: 2,
                overflow: 'hidden',
                background: 'rgba(255,255,255,0.12)',
              }}
            >
              {Array.from({ length: 12 }).map((_, i) => {
                const filled = i < Math.floor(sliderValue);
                const partial = i === Math.floor(sliderValue) && sliderValue % 1 !== 0;
                return (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: '100%',
                      background: filled
                        ? partial
                          ? 'rgba(255,255,255,0.5)'
                          : 'var(--border-focus)'
                        : 'rgba(255,255,255,0.12)',
                      borderRight: '1px solid rgba(0,0,0,0.1)',
                    }}
                  />
                );
              })}
            </div>
            {/* Size bubble (handle) */}
            <div
              style={{
                position: 'absolute',
                top: '50%',
                left: `${Math.max(0, (sliderValue - 1) / 11) * 100}%`,
                transform: 'translate(-50%, -50%)',
                width: 22,
                height: 22,
                borderRadius: 50,
                background: '#fff',
                border: '2px solid var(--border-focus)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 10,
                fontWeight: 700,
                color: '#000',
                boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              {Math.round(sliderValue)}
            </div>
          </div>
          <input
            type="range"
            min="1"
            max="12"
            value={sliderValue}
            onMouseDown={() => setIsAdjusting(true)}
            onMouseUp={() => setIsAdjusting(false)}
            onMouseLeave={() => setIsAdjusting(false)}
            onTouchStart={() => setIsAdjusting(true)}
            onTouchEnd={() => setIsAdjusting(false)}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSliderValue(v);
              setPen(penColor, v);
              setIsAdjusting(true);
            }}
            style={{
              width: '100%',
              accentColor: 'var(--border-focus)',
              cursor: 'pointer',
              opacity: 0,
              zIndex: 2,
            }}
          />
        </div>
      )}

      {/* Stroke style picker popup */}
      {showStylePicker && (
        <div
          style={{
            position: 'absolute',
            top: isHorizontal ? 'calc(100% + 6px)' : '100%',
            left: isHorizontal ? 0 : 'calc(100% + 6px)',
            right: isHorizontal ? 0 : undefined,
            bottom: isHorizontal ? undefined : 0,
            background: 'rgba(20, 18, 24, 0.9)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: '1px solid rgba(90, 74, 106, 0.35)',
            borderRadius: 10,
            padding: '8px 10px',
            minWidth: isHorizontal ? '140px' : undefined,
            minHeight: isHorizontal ? undefined : '140px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
            zIndex: 51,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
            Stroke style
          </div>
          {STROKE_STYLES.map((s) => {
            const active = strokeStyle === s.id;
            return (
              <button
                key={s.id}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={() => handleStyle(s.id as StrokeStyleId)}
                title={s.id}
                style={{
                  width: isHorizontal ? 120 : 44,
                  height: isHorizontal ? 44 : 120,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 16,
                  border: active ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
                  background: active ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.06)',
                  color: active ? 'var(--border-focus)' : 'var(--text-muted)',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      )}

      {/* More tools popup — hand tool, etc. */}
      {showMoreTools && (
        <div
          style={{
            position: 'absolute',
            top: isHorizontal ? 'calc(100% + 6px)' : '100%',
            left: isHorizontal ? 0 : 'calc(100% + 6px)',
            right: isHorizontal ? 0 : undefined,
            bottom: isHorizontal ? undefined : 0,
            background: 'rgba(20, 18, 24, 0.9)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            border: '1px solid rgba(90, 74, 106, 0.35)',
            borderRadius: 10,
            padding: '8px 10px',
            minWidth: isHorizontal ? '140px' : undefined,
            minHeight: isHorizontal ? undefined : '140px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
            zIndex: 51,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginBottom: 4 }}>
            More tools
          </div>
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => { setTool('hand'); setShowMoreTools(false); }}
            title="Hand tool"
            style={{
              width: isHorizontal ? 120 : 44,
              height: isHorizontal ? 44 : 120,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              border: tool === 'hand' ? '2px solid var(--border-focus)' : '1px solid rgba(255,255,255,0.25)',
              background: tool === 'hand' ? 'rgba(168, 85, 247, 0.2)' : 'rgba(255,255,255,0.06)',
              color: tool === 'hand' ? 'var(--border-focus)' : 'var(--text-muted)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            👋 Hand
          </button>
          <button
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => { setShowMoreTools(false); }}
            title="Close"
            style={{
              width: isHorizontal ? 120 : 44,
              height: isHorizontal ? 44 : 120,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              border: '1px solid rgba(255,255,255,0.25)',
              background: 'rgba(255,255,255,0.06)',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            ✕ Close
          </button>
        </div>
      )}

      {/* 4 dock slot indicators — shown while hovering over a slot during drag */}
      {isDragging && dragReadyRef.current && hoverSlot && (
        <div
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            top: 0,
            left: 0,
            width: '100vw',
            height: '100vh',
            zIndex: 49,
          }}
        >
          {slotPositions().map((slot) => {
            const active = slot.dock === hoverSlot;
            return (
              <div
                key={slot.dock}
                style={{
                  position: 'absolute',
                  left: slot.x,
                  top: slot.y,
                  width: isHorizontal ? 300 : 44,
                  height: isHorizontal ? 44 : 300,
                  background: active ? 'rgba(168, 85, 247, 0.25)' : 'rgba(255,255,255,0.06)',
                  border: active ? '2px dashed var(--border-focus)' : '1px dashed rgba(255,255,255,0.15)',
                  borderRadius: 8,
                  backdropFilter: active ? 'blur(4px)' : 'none',
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
