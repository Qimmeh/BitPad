/* frontend/src/components/FloatingToolkit.tsx — Dockable Codédex-styled drawing toolkit. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useAppStore } from '@/store/useAppStore';
import Icon from '@/components/Icon';
import type { IconName } from '@/components/Icon';
import type { ShapeKind, ToolId } from '@/types';

type Dock = 'top' | 'bottom' | 'left' | 'right';

const TOOLS: { id: ToolId; icon: IconName; label: string }[] = [
  { id: 'pen', icon: 'pen', label: 'Pen (1 / P)' },
  { id: 'pencil', icon: 'pencil', label: 'Pencil (2 / B)' },
  { id: 'highlighter', icon: 'highlighter', label: 'Highlighter (3 / H)' },
  { id: 'eraser', icon: 'eraser', label: 'Eraser (4 / E)' },
  { id: 'lasso', icon: 'lasso', label: 'Lasso (5 / L)' },
  { id: 'shapes', icon: 'shapes', label: 'Shapes (6 / S)' },
  { id: 'text', icon: 'text', label: 'Text (7 / T)' },
  { id: 'hand', icon: 'hand', label: 'Hand / Pan (8 / Space)' },
];

const COLORS: string[] = [
  '#FFFFFF',
  '#FACC15',
  '#A855F7',
  '#34D399',
  '#38BDF8',
  '#FB7185',
  '#FB923C',
];

const DOCK_STORAGE_KEY = 'bitpads-toolkit-dock';
const PRESETS_STORAGE_KEY = 'bitpads-stroke-presets-v2';
const CUSTOM_COLOR_KEY = 'bitpads-custom-color';

function defaultPresetsForTool(tool: ToolId): [number, number, number] {
  if (tool === 'eraser') return [10, 18, 28];
  if (tool === 'highlighter') return [12, 18, 26];
  return [3, 8, 14];
}

function loadSavedDock(): Dock {
  try {
    const v = localStorage.getItem(DOCK_STORAGE_KEY);
    if (v === 'top' || v === 'bottom' || v === 'left' || v === 'right') return v;
  } catch { /* ignore */ }
  return 'top';
}

function loadAllToolPresets(): Record<string, [number, number, number]> {
  try {
    const raw = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw as Record<string, [number, number, number]>;
  } catch { /* ignore */ }
  return {};
}

type StrokeStyleId = 'uniform' | 'pressure' | 'dashed' | 'dotted';
const STROKE_STYLES: { id: StrokeStyleId; label: string; preview: string }[] = [
  { id: 'uniform', label: 'Solid', preview: '────' },
  { id: 'pressure', label: 'Taper', preview: '▬▬▬▪' },
  { id: 'dashed', label: 'Dashed', preview: '─ ─ ─' },
  { id: 'dotted', label: 'Dotted', preview: '•••••' },
];

const SHAPE_KINDS: { id: ShapeKind; label: string }[] = [
  { id: 'line', label: 'Line' },
  { id: 'rect', label: 'Rect' },
  { id: 'circle', label: 'Circle' },
  { id: 'arrow', label: 'Arrow' },
];

const DOCK_THRESHOLD = 90;

export default function FloatingToolkit() {
  const tool = useAppStore((s) => s.tool);
  const shapeKind = useAppStore((s) => s.shapeKind);
  const penColor = useAppStore((s) => s.penColor);
  const penWidth = useAppStore((s) => s.penWidth);
  const strokeStyle = useAppStore((s) => s.strokeStyle);
  const setTool = useAppStore((s) => s.setTool);
  const setShapeKind = useAppStore((s) => s.setShapeKind);
  const setPen = useAppStore((s) => s.setPen);
  const setStrokeStyle = useAppStore((s) => s.setStrokeStyle);

  const [dock, setDock] = useState<Dock>(loadSavedDock);
  const [pos, setPos] = useState({ x: 0, y: 8 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoverSlot, setHoverSlot] = useState<Dock | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showSizeSlider, setShowSizeSlider] = useState(false);
  const [editingPresetIndex, setEditingPresetIndex] = useState<number | null>(null);
  const [showStylePicker, setShowStylePicker] = useState(false);
  const [showShapePicker, setShowShapePicker] = useState(false);
  const [customColor, setCustomColor] = useState<string | null>(() => {
    try {
      const c = localStorage.getItem(CUSTOM_COLOR_KEY);
      return c && /^#[0-9a-f]{6}$/i.test(c) ? c : null;
    } catch { return null; }
  });
  const [toolPresets, setToolPresets] = useState<Record<string, [number, number, number]>>(loadAllToolPresets);
  const sizePresets: [number, number, number] = toolPresets[tool] ?? defaultPresetsForTool(tool);

  const setSizePreset = (index: number, size: number) => {
    const clamped = Math.max(1, Math.min(32, Math.round(size)));
    const nextTuple: [number, number, number] = [...sizePresets] as [number, number, number];
    nextTuple[index] = clamped;
    const next = { ...toolPresets, [tool]: nextTuple };
    setToolPresets(next);
    try { localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };

  const editSizePreset = (index: number) => {
    setEditingPresetIndex(index);
    setPen(penColor, sizePresets[index]);
    setShowSizeSlider(true);
    setShowStylePicker(false);
  };

  const dockRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
    currentLeft: number;
    currentTop: number;
    pointerId: number;
    dock: Dock;
  }>({
    active: false,
    timer: null,
    startX: 0,
    startY: 0,
    origLeft: 0,
    origTop: 0,
    currentLeft: 0,
    currentTop: 0,
    pointerId: -1,
    dock: 'top',
  });

  // Dismiss popovers on outside click or Escape instead of abrupt auto-hide timers
  useEffect(() => {
    if (!showSizeSlider && !showStylePicker && !showShapePicker) return;
    const onPointerDown = (e: PointerEvent) => {
      if (dockRef.current?.contains(e.target as Node)) return;
      setShowSizeSlider(false);
      setShowStylePicker(false);
      setShowShapePicker(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSizeSlider(false);
        setShowStylePicker(false);
        setShowShapePicker(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSizeSlider, showStylePicker, showShapePicker]);

  useEffect(() => {
    if (tool !== 'shapes') setShowShapePicker(false);
  }, [tool]);

  useEffect(() => {
    try { localStorage.setItem(DOCK_STORAGE_KEY, dock); } catch { /* ignore */ }
  }, [dock]);

  const containerSize = () => {
    const parent = dockRef.current?.parentElement;
    return {
      W: parent?.clientWidth || window.innerWidth,
      H: parent?.clientHeight || window.innerHeight,
    };
  };

  const computeDockPos = useCallback((targetDock: Dock): { x: number; y: number } => {
    const el = dockRef.current;
    if (!el) return { x: 16, y: 8 };
    const { W, H } = containerSize();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    // On narrower viewports, drop the top dock below the top-left/top-right HUD pills so they never overlap
    const topY = W < 1060 ? 56 : 8;
    switch (targetDock) {
      case 'top':
        return { x: Math.max(12, (W - w) / 2), y: topY };
      case 'bottom':
        return { x: Math.max(12, (W - w) / 2), y: Math.max(58, H - h - 36) };
      case 'left':
        return { x: 12, y: Math.max(58, (H - h) / 2) };
      case 'right':
        return { x: Math.max(12, W - w - 12), y: Math.max(58, (H - h) / 2) };
    }
  }, []);

  useLayoutEffect(() => {
    setPos(computeDockPos(dock));
  }, [dock, computeDockPos, tool]);

  useEffect(() => {
    const parent = dockRef.current?.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(() => {
      if (!dragStateRef.current.active) setPos(computeDockPos(dock));
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, [dock, computeDockPos]);

  const computeSlots = useCallback((): { dock: Dock; x: number; y: number; w: number; h: number }[] => {
    const { W, H } = containerSize();
    return [
      { dock: 'top', x: Math.max(12, (W - 420) / 2), y: 8, w: 420, h: 58 },
      { dock: 'bottom', x: Math.max(12, (W - 420) / 2), y: Math.max(58, H - 112), w: 420, h: 58 },
      { dock: 'left', x: 12, y: Math.max(58, (H - 360) / 2), w: 82, h: 360 },
      { dock: 'right', x: Math.max(12, W - 94), y: Math.max(58, (H - 360) / 2), w: 82, h: 360 },
    ];
  }, []);

  const nearestDock = useCallback(
    (x: number, y: number, w: number, h: number): Dock | null => {
      const { W, H } = containerSize();
      const cands: { dock: Dock; dist: number }[] = [
        { dock: 'top', dist: Math.abs(y - 8) },
        { dock: 'bottom', dist: Math.abs(H - (y + h) - 56) },
        { dock: 'left', dist: x },
        { dock: 'right', dist: W - (x + w) },
      ];
      cands.sort((a, b) => a.dist - b.dist);
      return cands[0] && cands[0].dist <= DOCK_THRESHOLD ? cands[0].dock : null;
    },
    []
  );

  const startDragImmediate = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    suppressClickRef.current = false;
    if (dragStateRef.current.timer) clearTimeout(dragStateRef.current.timer);
    dragStateRef.current = {
      active: true,
      timer: null,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: pos.x,
      origTop: pos.y,
      currentLeft: pos.x,
      currentTop: pos.y,
      pointerId: e.pointerId,
      dock,
    };
    dockRef.current?.setPointerCapture(e.pointerId);
    setIsDragging(true);
  };

  const onGripDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    suppressClickRef.current = false;
    if (dragStateRef.current.timer) clearTimeout(dragStateRef.current.timer);
    dragStateRef.current = {
      active: false,
      timer: null,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: pos.x,
      origTop: pos.y,
      currentLeft: pos.x,
      currentTop: pos.y,
      pointerId: e.pointerId,
      dock,
    };
    dragStateRef.current.timer = setTimeout(() => {
      dockRef.current?.setPointerCapture(dragStateRef.current.pointerId);
      dragStateRef.current.active = true;
      setIsDragging(true);
    }, 600);
  };

  const onGripUp = () => {
    if (dragStateRef.current.timer) clearTimeout(dragStateRef.current.timer);
    dragStateRef.current.timer = null;
    if (dragStateRef.current.active) {
      suppressClickRef.current = true;
      suppressClickTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
        suppressClickTimerRef.current = null;
      }, 400);
    }
  };

  const onToolkitClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClickRef.current = false;
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = null;
  };

  useEffect(() => {
    if (!isDragging) return;

    const onMove = (e: PointerEvent) => {
      if (!dragStateRef.current.active || !dockRef.current) return;
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      const nextX = dragStateRef.current.origLeft + dx;
      const nextY = dragStateRef.current.origTop + dy;
      dragStateRef.current.currentLeft = nextX;
      dragStateRef.current.currentTop = nextY;
      setPos({ x: nextX, y: nextY });
      const slot = nearestDock(nextX, nextY, dockRef.current.offsetWidth, dockRef.current.offsetHeight);
      setHoverSlot(slot);
    };

    const onUp = () => {
      if (dragStateRef.current.timer) clearTimeout(dragStateRef.current.timer);
      dragStateRef.current.timer = null;
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      setIsDragging(false);
      if (dockRef.current) {
        const slot = nearestDock(
          dragStateRef.current.currentLeft,
          dragStateRef.current.currentTop,
          dockRef.current.offsetWidth,
          dockRef.current.offsetHeight
        );
        const target = slot ?? dragStateRef.current.dock;
        setDock(target);
        setPos(computeDockPos(target));
      }
      setHoverSlot(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging, nearestDock, computeDockPos]);

  useEffect(() => () => {
    if (dragStateRef.current.timer) clearTimeout(dragStateRef.current.timer);
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
  }, []);

  useEffect(() => {
    const cancelPendingPress = () => {
      if (dragStateRef.current.active || !dragStateRef.current.timer) return;
      clearTimeout(dragStateRef.current.timer);
      dragStateRef.current.timer = null;
    };
    window.addEventListener('pointerup', cancelPendingPress);
    window.addEventListener('pointercancel', cancelPendingPress);
    return () => {
      window.removeEventListener('pointerup', cancelPendingPress);
      window.removeEventListener('pointercancel', cancelPendingPress);
    };
  }, []);

  const isHorizontal = dock === 'top' || dock === 'bottom';
  const canSetColor = tool === 'pen' || tool === 'pencil' || tool === 'highlighter' || tool === 'shapes';
  const canSetStrokeStyle = tool === 'pen' || tool === 'pencil' || tool === 'highlighter' || tool === 'shapes';
  const canSetWidth = canSetColor || tool === 'eraser';

  return (
    <>
      {/* Dock slot guides while dragging */}
      {isDragging && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 54,
          }}
        >
          {computeSlots().map((slot) => {
            const active = slot.dock === hoverSlot;
            return (
              <div
                key={slot.dock}
                style={{
                  position: 'absolute',
                  left: slot.x,
                  top: slot.y,
                  width: slot.w,
                  height: slot.h,
                  borderRadius: 12,
                  background: active ? 'rgba(168, 85, 247, 0.22)' : 'rgba(255, 255, 255, 0.04)',
                  border: active ? '2px dashed var(--accent)' : '1px dashed rgba(255, 255, 255, 0.16)',
                  transition: 'all 0.12s ease',
                }}
              />
            );
          })}
        </div>
      )}

      <div
        ref={dockRef}
        className="glass-panel no-drag"
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDownCapture={onGripDown}
        onPointerUpCapture={onGripUp}
        onPointerCancelCapture={onGripUp}
        onClickCapture={onToolkitClickCapture}
        title="Drag the grip handle or hold anywhere for 0.6s to dock"
        style={{
          position: 'absolute',
          left: pos.x,
          top: pos.y,
          zIndex: 62,
          display: isHorizontal ? 'flex' : 'grid',
          flexDirection: 'column',
          flexWrap: 'nowrap',
          gridTemplateColumns: isHorizontal ? undefined : '22px 32px',
          gridTemplateRows: isHorizontal ? undefined : 'auto auto',
          alignItems: 'center',
          justifyContent: 'center',
          gap: isHorizontal ? 2 : '3px 2px',
          padding: isHorizontal ? '5px 8px' : '7px 6px',
          borderRadius: 12,
          border: '1px solid rgba(148, 163, 184, 0.22)',
          transition: isDragging ? 'none' : 'left 0.2s ease, top 0.2s ease',
          width: isHorizontal ? 'max-content' : undefined,
          maxWidth: 'calc(100% - 24px)',
          touchAction: 'none',
          cursor: isDragging ? 'grabbing' : 'default',
        }}
      >
        {/* Visible drag grip handle */}
        <div
          className="toolkit-grip"
          onPointerDown={startDragImmediate}
          title="Drag to dock toolkit (top, bottom, left, right)"
          aria-label="Drag toolkit"
          style={{
            width: isHorizontal ? 22 : 34,
            height: isHorizontal ? 34 : 20,
            marginRight: isHorizontal ? 2 : 0,
            gridColumn: isHorizontal ? undefined : '1 / span 2',
            fontSize: 12,
            letterSpacing: -1,
            lineHeight: 1,
          }}
        >
          {isHorizontal ? '⋮⋮' : '⋯'}
        </div>

        {/* Tool buttons */}
        <div
          style={{
            display: 'flex',
            flexDirection: isHorizontal ? 'row' : 'column',
            alignItems: 'center',
            gap: isHorizontal ? 4 : 1,
            justifyContent: 'center',
            paddingRight: isHorizontal ? 12 : 0,
            gridColumn: isHorizontal ? undefined : 2,
            gridRow: isHorizontal ? undefined : 1,
          }}
        >
          {TOOLS.map((t) => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setTool(t.id);
                  if (t.id === 'shapes') setShowShapePicker((v) => !v);
                  else setShowShapePicker(false);
                }}
                title={t.label}
                className={`icon-btn ${active ? 'active' : ''}`}
                style={{
                  width: isHorizontal ? 38 : 38,
                  height: isHorizontal ? 38 : 38,
                  borderRadius: 8,
                  background: active ? 'rgba(168, 85, 247, 0.26)' : 'rgba(255,255,255,0.03)',
                  border: active ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.05)',
                  color: active ? '#f3e8ff' : 'var(--text-muted)',
                }}
              >
                <Icon name={t.icon} size={16} />
              </button>
            );
          })}
        </div>

        <div style={{
          display: isHorizontal ? 'flex' : 'contents',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderTop: isHorizontal ? '1px solid var(--border)' : undefined,
          paddingTop: isHorizontal ? 4 : undefined,
        }}>

        <div
          style={{
            width: isHorizontal ? 1 : 28,
            height: isHorizontal ? 24 : 1,
            background: 'var(--border)',
            flexShrink: 0,
            display: 'none',
          }}
        />

        {/* Color swatches */}
        <div
          style={{
            display: canSetColor ? 'flex' : 'none',
            flexDirection: isHorizontal ? 'row' : 'column',
            alignItems: 'center',
            gap: isHorizontal ? 5 : 4,
            paddingTop: 0,
            gridColumn: isHorizontal ? undefined : 1,
            gridRow: isHorizontal ? undefined : '1 / span 2',
          }}
        >
          {COLORS.map((c) => {
            const selected = penColor.toLowerCase() === c.toLowerCase();
            return (
              <button
                key={c}
                onClick={() => setPen(c, penWidth)}
                title={`Color ${c}`}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: '50%',
                  background: c,
                  border: selected ? '2px solid #fff' : '1px solid rgba(255,255,255,0.2)',
                  boxShadow: selected ? '0 0 0 2px var(--accent)' : 'none',
                  flexShrink: 0,
                  transition: 'transform 0.1s ease',
                }}
              />
            );
          })}
          {customColor && !COLORS.some((c) => c.toLowerCase() === customColor.toLowerCase()) && (
            <button
              onClick={() => setPen(customColor, penWidth)}
              title={`Recent custom color ${customColor}`}
              style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                background: customColor,
                border: penColor.toLowerCase() === customColor.toLowerCase() ? '2px solid #fff' : '1px solid rgba(255,255,255,0.28)',
                boxShadow: penColor.toLowerCase() === customColor.toLowerCase() ? '0 0 0 2px var(--accent)' : 'none',
                flexShrink: 0,
              }}
            />
          )}
          {/* Custom color picker */}
          <label
            title="Custom color"
            style={{
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: 'conic-gradient(#facc15, #a855f7, #38bdf8, #34d399, #fb7185, #facc15)',
              border: '1px solid rgba(255,255,255,0.35)',
              cursor: 'pointer',
              position: 'relative',
              overflow: 'hidden',
              flexShrink: 0,
            }}
          >
            <input
              type="color"
              value={penColor}
              onChange={(e) => {
                const next = e.target.value;
                setPen(next, penWidth);
                setCustomColor(next);
                try { localStorage.setItem(CUSTOM_COLOR_KEY, next); } catch { /* ignore */ }
              }}
              style={{
                position: 'absolute',
                inset: 0,
                opacity: 0,
                cursor: 'pointer',
                width: '100%',
                height: '100%',
              }}
            />
          </label>
        </div>

        <div
          style={{
            width: isHorizontal ? 1 : 0,
            height: isHorizontal ? 22 : 0,
            background: 'var(--border)',
            flexShrink: 0,
            display: isHorizontal ? 'block' : 'none',
          }}
        />

        {/* Three editable stroke size presets; each dot uses its actual px diameter. */}
        <div
          style={{
            display: canSetWidth ? 'flex' : 'none',
            flexDirection: isHorizontal ? 'row' : 'column',
            alignItems: 'center',
            gap: isHorizontal ? 2 : 3,
            paddingTop: 0,
            gridColumn: isHorizontal ? undefined : 2,
            gridRow: isHorizontal ? undefined : 2,
            justifyContent: isHorizontal ? undefined : 'center',
          }}
        >
          {sizePresets.map((size, index) => {
            const active = Math.abs(penWidth - size) < 0.01;
            return (
              <button
                key={index}
                aria-label={`Stroke size preset ${index + 1}: ${size} px`}
                onClick={() => {
                  setPen(penColor, size);
                  setEditingPresetIndex(index);
                  setShowSizeSlider(true);
                  setShowStylePicker(false);
                }}
                title={`Preset ${index + 1}: ${size}px — click to adjust`}
                onContextMenu={(event) => {
                  event.preventDefault();
                  editSizePreset(index);
                }}
                onDoubleClick={() => editSizePreset(index)}
                style={{
                  width: isHorizontal ? 28 : 26,
                  height: isHorizontal ? 28 : 26,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: active ? 'rgba(168, 85, 247, 0.2)' : 'transparent',
                  border: active ? '1px solid var(--accent)' : '1px solid transparent',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    width: Math.min(size, 20),
                    height: Math.min(size, 20),
                    borderRadius: '50%',
                    background: '#fff',
                    display: 'block',
                  }}
                />
              </button>
            );
          })}

          {/* Stroke style button */}
          <button
            hidden={!canSetStrokeStyle}
            onClick={() => {
              setShowStylePicker((v) => !v);
              setShowSizeSlider(false);
            }}
            title={`Stroke style: ${strokeStyle}`}
            className="icon-btn"
            style={{
              width: isHorizontal ? 28 : 24,
              height: isHorizontal ? 28 : 24,
              fontFamily: 'var(--font-mono)',
              fontSize: 15,
              fontWeight: 700,
              color: strokeStyle !== 'uniform' ? 'var(--pixel-yellow)' : 'var(--text-muted)',
              background: strokeStyle !== 'uniform' ? 'rgba(250, 204, 21, 0.14)' : 'rgba(255,255,255,0.03)',
              borderColor: strokeStyle !== 'uniform' ? 'rgba(250, 204, 21, 0.4)' : 'rgba(255,255,255,0.08)',
            }}
          >
            ~
          </button>
        </div>

        </div>

        {/* Fine-tune Size Slider Popup */}
        {showSizeSlider && (
          <div
            className="popover-panel"
            style={{
              position: 'absolute',
              top: dock === 'bottom' ? 'auto' : isHorizontal ? 'calc(100% + 8px)' : 0,
              bottom: dock === 'bottom' ? 'calc(100% + 8px)' : 'auto',
              left: dock === 'right' ? 'auto' : isHorizontal ? '50%' : 'calc(100% + 8px)',
              right: dock === 'right' ? 'calc(100% + 8px)' : 'auto',
              transform: isHorizontal ? 'translateX(-50%)' : 'none',
              padding: '10px 14px',
              width: 210,
              zIndex: 70,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                {editingPresetIndex === null ? 'Stroke Width' : `Preset ${editingPresetIndex + 1}`}
              </span>
              <span className="badge-pixel gold">{penWidth} px</span>
            </div>
            <div style={{ position: 'relative', height: 24, display: 'flex', alignItems: 'center' }}>
              <div
                style={{
                  width: '100%',
                  height: 6,
                  borderRadius: 99,
                  background: 'var(--surface-lift)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${((Math.min(penWidth, 32) - 1) / 31) * 100}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, var(--accent), var(--pixel-yellow))',
                  }}
                />
              </div>
              <input
                type="range"
                min={1}
                max={32}
                value={Math.min(penWidth, 32)}
                onChange={(e) => {
                  const nextSize = Number(e.target.value);
                  setPen(penColor, nextSize);
                  if (editingPresetIndex !== null) setSizePreset(editingPresetIndex, nextSize);
                }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  opacity: 0,
                  cursor: 'pointer',
                }}
              />
            </div>
          </div>
        )}

        {/* Stroke Style Picker Popup */}
        {showStylePicker && (
          <div
            className="popover-panel"
            style={{
              position: 'absolute',
              top: dock === 'bottom' ? 'auto' : isHorizontal ? 'calc(100% + 8px)' : 0,
              bottom: dock === 'bottom' ? 'calc(100% + 8px)' : 'auto',
              right: dock === 'left' ? 'auto' : 0,
              left: dock === 'left' ? 'calc(100% + 8px)' : 'auto',
              padding: 10,
              width: 176,
              zIndex: 70,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div className="section-header" style={{ padding: '2px 6px', marginBottom: 4 }}>
              Stroke Style
            </div>
            {STROKE_STYLES.map((s) => {
              const active = strokeStyle === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setStrokeStyle(s.id);
                    setShowStylePicker(false);
                  }}
                  className="menu-item"
                  style={{
                    justifyContent: 'space-between',
                    background: active ? 'rgba(168, 85, 247, 0.2)' : 'transparent',
                    color: active ? '#e9d5ff' : 'var(--text)',
                    border: active ? '1px solid var(--accent)' : '1px solid transparent',
                  }}
                >
                  <span>{s.label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-muted)' }}>
                    {s.preview}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Shape Kind Picker Popup */}
        {showShapePicker && tool === 'shapes' && (
          <div
            className="popover-panel"
            style={{
              position: 'absolute',
              top: dock === 'bottom' ? 'auto' : isHorizontal ? 'calc(100% + 8px)' : 0,
              bottom: dock === 'bottom' ? 'calc(100% + 8px)' : 'auto',
              left: dock === 'right' ? 'auto' : isHorizontal ? '50%' : 'calc(100% + 8px)',
              right: dock === 'right' ? 'calc(100% + 8px)' : 'auto',
              transform: isHorizontal ? 'translateX(-50%)' : 'none',
              padding: 8,
              display: 'flex',
              gap: 6,
              zIndex: 70,
            }}
          >
            {SHAPE_KINDS.map((k) => {
              const active = shapeKind === k.id;
              return (
                <button
                  key={k.id}
                  onClick={() => {
                    setShapeKind(k.id);
                    setShowShapePicker(false);
                  }}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 700,
                    background: active ? 'rgba(250, 204, 21, 0.2)' : 'var(--surface)',
                    border: active ? '1px solid var(--pixel-yellow)' : '1px solid var(--border)',
                    color: active ? 'var(--pixel-yellow)' : 'var(--text-muted)',
                  }}
                >
                  {k.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
