/* frontend/src/components/Canvas.tsx — Codédex-styled multi-page infinite-scroll drawing canvas. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Note, NoteImage, PaperStyle, PaperTheme, ShapeKind, Stroke, TextBox, ToolId } from '@/types';
import { A4 } from '@/types';
import { cloneStrokes, createStroke, newStrokeId, strokeBounds } from '@/lib/strokes';
import { decodeNoteFile } from '@/lib/notability-import';
import { importCourseFile } from '@/lib/course-import';
import { db } from '@/lib/db';
import FloatingToolkit from '@/components/FloatingToolkit';
import Icon from '@/components/Icon';
import PagesSidebar from '@/components/PagesSidebar';
import { MoreOptionsPopover, SharePopover } from '@/components/CanvasPopovers';
import AiSidebar from '@/components/AiSidebar';
import { getEffectiveAppZoomFactor } from '@/lib/appZoom';
import { buildPdfFromPageCanvases } from '@/lib/pdf-export';

const PAPER_PALETTES: Record<PaperTheme, { bg: string; pattern: string; margin: string; border: string; pageTag: string }> = {
  dark: {
    bg: '#0d111a',
    pattern: 'rgba(148, 163, 184, 0.24)',
    margin: 'rgba(168, 85, 247, 0.22)',
    border: 'rgba(148, 163, 184, 0.16)',
    pageTag: 'rgba(148, 163, 184, 0.38)',
  },
  warm: {
    bg: '#f5efe0',
    pattern: 'rgba(120, 100, 70, 0.22)',
    margin: 'rgba(217, 119, 6, 0.28)',
    border: 'rgba(120, 100, 70, 0.24)',
    pageTag: 'rgba(120, 100, 70, 0.5)',
  },
  light: {
    bg: '#f8fafc',
    pattern: 'rgba(100, 116, 139, 0.22)',
    margin: 'rgba(168, 85, 247, 0.24)',
    border: 'rgba(100, 116, 139, 0.24)',
    pageTag: 'rgba(100, 116, 139, 0.55)',
  },
};

const IS_IPAD = typeof navigator !== 'undefined' && (/iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));

const PAGE_W = A4.width;
const PAGE_H = A4.height;
const PAGE_GAP = 28;
const PADDING = 32;
const HIGHLIGHTER_WIDTH = 18;
const PITCH = PAGE_H + PAGE_GAP;
const APP_ZOOM_STORAGE_KEY = 'bitpads-app-zoom-v7';

function getAppZoomFactor() {
  const savedZoom = Number(window.localStorage.getItem(APP_ZOOM_STORAGE_KEY));
  return getEffectiveAppZoomFactor(Number.isFinite(savedZoom) && savedZoom >= 0.5 && savedZoom <= 2 ? savedZoom : 1);
}

type PagePoint = { x: number; y: number };
type PopoverKind = 'share' | 'more' | 'ai' | null;
type CanvasInputEvent = React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement> | MouseEvent;

function buildShapePoints(kind: ShapeKind, a: PagePoint, b: PagePoint): PagePoint[] {
  if (kind === 'line') {
    return [a, b];
  }
  if (kind === 'rect') {
    return [
      { x: a.x, y: a.y },
      { x: b.x, y: a.y },
      { x: b.x, y: b.y },
      { x: a.x, y: b.y },
      { x: a.x, y: a.y },
    ];
  }
  if (kind === 'circle') {
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    const rx = Math.abs(b.x - a.x) / 2;
    const ry = Math.abs(b.y - a.y) / 2;
    const pts: PagePoint[] = [];
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(theta) * rx, y: cy + Math.sin(theta) * ry });
    }
    return pts;
  }
  // arrow
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const len = Math.max(12, Math.min(28, Math.hypot(b.x - a.x, b.y - a.y) * 0.25));
  const head1 = {
    x: b.x - len * Math.cos(angle - Math.PI / 6),
    y: b.y - len * Math.sin(angle - Math.PI / 6),
  };
  const head2 = {
    x: b.x - len * Math.cos(angle + Math.PI / 6),
    y: b.y - len * Math.sin(angle + Math.PI / 6),
  };
  return [a, b, head1, b, head2];
}

function isNearlyStraight(points: PagePoint[]): boolean {
  if (points.length < 2) return false;
  const first = points[0];
  const last = points[points.length - 1];
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  if (length < 36) return false;
  const maxDeviation = Math.max(8, length * 0.045);
  return points.every((point) => {
    const distance = Math.abs((last.y - first.y) * point.x - (last.x - first.x) * point.y + last.x * first.y - last.y * first.x) / length;
    return distance <= maxDeviation;
  });
}

type SaveStatus = 'saving' | 'local' | 'syncing' | 'synced' | 'offline' | 'save-error' | 'sync-error';

export default function Canvas({ onBack, onOpenAccount, onDeleteNote, saveStatus, syncError }: { onBack: () => void; onOpenAccount: () => void; onDeleteNote: (note: Note) => void; saveStatus: SaveStatus; syncError?: string | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backgroundImagesRef = useRef(new Map<string, HTMLImageElement>());
  const [, setBackgroundRevision] = useState(0);

  const activeStrokeRef = useRef<Stroke | null>(null);
  const imageDragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    start: PagePoint;
    original: NoteImage;
    draft: NoteImage;
    changed: boolean;
  } | null>(null);
  const selectedImageRef = useRef<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const straightenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const straightLineStartRef = useRef<PagePoint | null>(null);
  const straightLineArmedRef = useRef(false);
  const straightLineSnappedRef = useRef(false);
  const shapeStartRef = useRef<PagePoint | null>(null);
  const drawingRef = useRef(false);
  const erasedChangedRef = useRef(false);
  const lassoRef = useRef<PagePoint[]>([]);
  const lassoDragRef = useRef<{
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const panRef = useRef<{
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);

  const sizeRef = useRef({ w: 800, h: 600 });
  const renderScaleRef = useRef(window.devicePixelRatio || 1);
  const scrollRef = useRef({ left: 0, top: 0 });
  const isPinchingRef = useRef(false);
  const pinchAnchorRef = useRef<{ x: number; y: number; worldX: number; worldY: number } | null>(null);
  const firstTouchStrokeIdRef = useRef<string | null>(null);

  const tool = useAppStore((s) => s.tool);
  const shapeKind = useAppStore((s) => s.shapeKind);
  const penColor = useAppStore((s) => s.penColor);
  const penWidth = useAppStore((s) => s.penWidth);
  const strokeStyle = useAppStore((s) => s.strokeStyle);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const notes = useAppStore((s) => s.notes);
  const folders = useAppStore((s) => s.folders);
  const selectedStrokeIds = useAppStore((s) => s.selectedStrokeIds);
  const zoom = useAppStore((s) => s.zoom);
  const historyIndex = useAppStore((s) => s.historyIndex);
  const historyLength = useAppStore((s) => s.history.length);
  const showPagesSidebar = useAppStore((s) => s.showPagesSidebar);
  const scanlines = useAppStore((s) => s.scanlines);
  const penMode = useAppStore((s) => s.penMode);
  const defaultPaperStyle = useAppStore((s) => s.defaultPaperStyle);
  const paperTheme = useAppStore((s) => s.paperTheme);
  const setPaperTheme = useAppStore((s) => s.setPaperTheme);
  const setTool = useAppStore((s) => s.setTool);

  const pushHistory = useAppStore((s) => s.pushHistory);
  const undo = useAppStore((s) => s.undo);
  const redo = useAppStore((s) => s.redo);
  const setSelectedStrokeIds = useAppStore((s) => s.setSelectedStrokeIds);
  const setZoom = useAppStore((s) => s.setZoom);
  const updateNote = useAppStore((s) => s.updateNote);
  const addNote = useAppStore((s) => s.addNote);
  const setStrokes = useAppStore((s) => s.setStrokes);
  const initHistory = useAppStore((s) => s.initHistory);
  const clearStrokes = useAppStore((s) => s.clearStrokes);
  const moveNoteToFolder = useAppStore((s) => s.moveNoteToFolder);
  const togglePagesSidebar = useAppStore((s) => s.togglePagesSidebar);
  const setShowPagesSidebar = useAppStore((s) => s.setShowPagesSidebar);
  const setScanlines = useAppStore((s) => s.setScanlines);
  const setPenMode = useAppStore((s) => s.setPenMode);

  const setSelectedImage = useCallback((id: string | null) => {
    selectedImageRef.current = id;
    setSelectedImageId(id);
  }, []);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId]
  );
  useEffect(() => {
    // A page-level Undo belongs to the note where the action happened.
    // Dismiss it when navigating to another note so Ctrl+Z cannot edit that note.
    setToastAction(null);
    setToast(null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
  }, [activeNoteId]);
  useEffect(() => {
    backgroundImagesRef.current.clear();
    setSelectedImage(null);
  }, [activeNoteId]);
  const noteStrokes = activeNote?.strokes ?? [];
  const paperStyle: PaperStyle = activeNote?.paperStyle ?? defaultPaperStyle;

  const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
  const [showAiSidebar, setShowAiSidebar] = useState(false);
  const [currentPage, setCurrentPage] = useState(0);
  const [textDraft, setTextDraft] = useState<{ id?: string; x: number; y: number; text: string; color: string; fontSize: number } | null>(null);
  const spaceToolRestoreRef = useRef<ToolId | null>(null);
  const currentPageRef = useRef(0);
  const [pageNotice, setPageNotice] = useState<number | null>(null);
  const pageNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastAction, setToastAction] = useState<{ label: string; onClick: () => void } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewportSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredViewportRef = useRef<{ noteId: string; key: string } | null>(null);

  const showToast = useCallback((msg: string, action?: { label: string; onClick: () => void }) => {
    setToast(msg);
    setToastAction(action ?? null);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      setToastAction(null);
      toastTimerRef.current = null;
    }, action ? 6000 : 1800);
  }, []);

  const showPageNotice = useCallback((page: number) => {
    setPageNotice(page);
    if (pageNoticeTimerRef.current) clearTimeout(pageNoticeTimerRef.current);
    pageNoticeTimerRef.current = setTimeout(() => {
      setPageNotice(null);
      pageNoticeTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => () => {
    if (pageNoticeTimerRef.current) clearTimeout(pageNoticeTimerRef.current);
  }, []);

  const changeZoom = useCallback((delta: number) => {
    const previous = useAppStore.getState().zoom;
    const next = Math.max(0.25, Math.min(4, Number((previous + delta).toFixed(2))));
    if (next === previous) return;
    setZoom(next);
    showToast(`Canvas ${delta > 0 ? '+' : ''}${Math.round(((next - previous) / 1.25) * 100)}% · ${Math.round((next / 1.25) * 100)}%`);
  }, [setZoom, showToast]);

  /* Compute pageCount from stored pageCount and highest stroke Y */
  const maxPageFromStrokes = useMemo(() => {
    let maxP = 0;
    for (const s of noteStrokes) {
      for (const p of s.points) {
        const idx = Math.floor(Math.max(0, p.y) / PITCH);
        if (idx > maxP) maxP = idx;
      }
    }
    return maxP;
  }, [noteStrokes]);

  const [pageCount, setPageCount] = useState(1);

  useEffect(() => {
    const minPages = Math.max(1, activeNote?.pageCount ?? 1, maxPageFromStrokes + 1);
    setPageCount(minPages);
  }, [activeNoteId, activeNote?.pageCount, maxPageFromStrokes]);

  const activeStrokes = useCallback((): Stroke[] => {
    const { notes: all, activeNoteId: id } = useAppStore.getState();
    return all.find((n) => n.id === id)?.strokes ?? [];
  }, []);

  const pageHasStrokes = useCallback(
    (pageIndex: number) => {
      const top = pageIndex * PITCH;
      const bottom = top + PAGE_H;
      return activeStrokes().some((s) => s.points.some((p) => p.y >= top && p.y <= bottom));
    },
    [activeStrokes]
  );

  const maybeAddPage = useCallback(() => {
    if (pageCount === 0) return;
    if (pageHasStrokes(pageCount - 1)) {
      const next = pageCount + 1;
      setPageCount(next);
      if (activeNoteId) updateNote(activeNoteId, { pageCount: next });
    }
  }, [pageCount, pageHasStrokes, activeNoteId, updateNote]);

  /* ---------- geometry & coordinate mapping ---------- */

  const layout = useCallback(() => {
    const { w, h } = sizeRef.current;
    const baseScale = Math.max(
      0.1,
      Math.min((w - PADDING * 2) / PAGE_W, (h - PADDING * 2 - 190) / PAGE_H)
    );
    const scale = baseScale * zoom;
    const totalContentW = PAGE_W * scale + PADDING * 2;
    const totalContentH = (pageCount * PAGE_H + Math.max(0, pageCount - 1) * PAGE_GAP) * scale + PADDING * 2 + 56;
    const spacerW = Math.max(w, totalContentW);
    const spacerH = Math.max(h, totalContentH);
    const offsetX = (spacerW - PAGE_W * scale) / 2 - scrollRef.current.left;
    const offsetY = PADDING + 190 - scrollRef.current.top;
    return { scale, offsetX, offsetY, spacerW, spacerH };
  }, [zoom, pageCount]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const touchPasteHelpersRef = useRef<{
    toPage: (clientX: number, clientY: number, isOffset?: boolean) => PagePoint & { page: number };
    inPage: (p: PagePoint & { page: number }) => boolean;
    imageAtPoint: (p: PagePoint) => NoteImage | null;
    pasteImageFromClipboard: (targetPoint?: PagePoint & { page: number }, options?: { silentOnCancel?: boolean }) => Promise<void>;
    draw: () => void;
    hasOpenPopover: boolean;
    hasTextDraft: boolean;
  }>(null!);

  const pageForY = useCallback(
    (worldY: number): number => {
      const idx = Math.floor(Math.max(worldY, 0) / PITCH);
      return Math.min(pageCount - 1, Math.max(0, idx));
    },
    [pageCount]
  );

  const toPage = useCallback(
    (xIn: number, yIn: number, isCanvasLocal = false): PagePoint & { page: number } => {
      const viewport = boxRef.current!;
      const rect = viewport.getBoundingClientRect();
      const { scale, offsetX, offsetY } = layout();
      const appZoomFactor = getAppZoomFactor();
      const cssX = xIn / appZoomFactor - (isCanvasLocal ? 0 : rect.left);
      const cssY = yIn / appZoomFactor - (isCanvasLocal ? 0 : rect.top);
      const x = (cssX - offsetX) / scale;
      const y = (cssY - offsetY) / scale;
      return { x, y, page: pageForY(y) };
    },
    [layout, pageForY]
  );

  const inPage = useCallback((p: PagePoint & { page: number }) => {
    const localY = p.y - p.page * PITCH;
    return p.x >= 0 && localY >= 0 && p.x <= PAGE_W && localY <= PAGE_H;
  }, []);

  /* ---------- painting ---------- */

  const paintPaperPattern = (ctx: CanvasRenderingContext2D, pageY: number, scale: number) => {
    if (paperStyle === 'blank') return;
    const palette = PAPER_PALETTES[paperTheme];

    if (paperStyle === 'dots') {
      ctx.fillStyle = palette.pattern;
      const step = 32;
      const r = Math.max(1.1, 1.4 / Math.sqrt(scale));
      for (let x = step; x < PAGE_W; x += step) {
        for (let y = step; y < PAGE_H; y += step) {
          ctx.beginPath();
          ctx.arc(x, pageY + y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (paperStyle === 'ruled') {
      ctx.strokeStyle = palette.pattern;
      ctx.lineWidth = 1 / scale;
      const step = 40;
      ctx.beginPath();
      for (let y = 72; y < PAGE_H - 32; y += step) {
        ctx.moveTo(32, pageY + y);
        ctx.lineTo(PAGE_W - 32, pageY + y);
      }
      ctx.stroke();
      /* Margin accent line */
      ctx.strokeStyle = palette.margin;
      ctx.beginPath();
      ctx.moveTo(84, pageY + 24);
      ctx.lineTo(84, pageY + PAGE_H - 24);
      ctx.stroke();
      return;
    }

    if (paperStyle === 'grid') {
      ctx.strokeStyle = palette.pattern;
      ctx.lineWidth = 1 / scale;
      const step = 36;
      ctx.beginPath();
      for (let x = step; x < PAGE_W; x += step) {
        ctx.moveTo(x, pageY);
        ctx.lineTo(x, pageY + PAGE_H);
      }
      for (let y = step; y < PAGE_H; y += step) {
        ctx.moveTo(0, pageY + y);
        ctx.lineTo(PAGE_W, pageY + y);
      }
      ctx.stroke();
    }
  };

  const paintTextBoxes = (ctx: CanvasRenderingContext2D, texts: TextBox[]) => {
    for (const item of texts) {
      if (!item.text) continue;
      ctx.save();
      ctx.fillStyle = item.color;
      ctx.font = `600 ${item.fontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textBaseline = 'top';
      const lines = item.text.split('\n');
      const lineHeight = item.fontSize * 1.35;
      lines.forEach((line, idx) => {
        ctx.fillText(line, item.x, item.y + idx * lineHeight);
      });
      ctx.restore();
    }
  };

  const paintStroke = (ctx: CanvasRenderingContext2D, s: Stroke) => {
    if (s.points.length === 0) return;
    const isHighlighter = s.width >= HIGHLIGHTER_WIDTH;
    const isPencil = (s as Stroke & { opacity?: number }).opacity !== undefined;

    ctx.save();
    ctx.globalAlpha = isHighlighter ? 0.36 : isPencil ? 0.78 : 1;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, Math.max(s.width / 2, 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (s.style === 'dashed' || s.style === 'dotted') {
      const dash =
        s.style === 'dotted'
          ? [Math.max(s.width * 0.4, 2), Math.max(s.width * 1.1, 5)]
          : [Math.max(s.width * 1.8, 8), Math.max(s.width * 1.0, 5)];
      ctx.setLineDash(dash);
      ctx.lineWidth = s.width;
      ctx.beginPath();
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
        ctx.beginPath();
        ctx.lineWidth = Math.max(1, s.width * (1 - t * 0.65));
        ctx.moveTo(s.points[i].x, s.points[i].y);
        ctx.lineTo(s.points[i + 1].x, s.points[i + 1].y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;

    const dpr = renderScaleRef.current;
    const { w, h } = sizeRef.current;
    const { scale, offsetX, offsetY } = layout();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    /* Desk backdrop */
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    /* Visible world Y band for fast culling */
    const visTop = -offsetY / scale - 40;
    const visBottom = (h - offsetY) / scale + 40;

    if (activeNote?.title) {
      ctx.save();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.96)';
      ctx.font = `700 ${34 / scale}px Silkscreen, "JetBrains Mono", monospace`;
      ctx.textBaseline = 'bottom';
      ctx.fillText(activeNote.title, 0, -42 / scale, PAGE_W);
      ctx.restore();
    }

    for (let i = 0; i < pageCount; i++) {
      const pageY = i * PITCH;
      if (pageY + PAGE_H < visTop || pageY > visBottom) continue;

      /* Page shadow & paper */
      const palette = PAPER_PALETTES[paperTheme];
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, pageY, PAGE_W, PAGE_H);
      ctx.restore();

      const backgroundUrl = activeNote?.pageBackgrounds?.[i];
      if (backgroundUrl) {
        let image = backgroundImagesRef.current.get(backgroundUrl);
        if (!image) {
          image = new Image();
          backgroundImagesRef.current.set(backgroundUrl, image);
          image.onload = () => setBackgroundRevision((revision) => revision + 1);
          image.src = backgroundUrl;
        }
        if (image.complete && image.naturalWidth > 0) {
          ctx.drawImage(image, 0, pageY, PAGE_W, PAGE_H);
        } else {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, pageY, PAGE_W, PAGE_H);
        }
      }

      /* Paper border & pattern */
      if (!backgroundUrl) paintPaperPattern(ctx, pageY, scale);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1 / scale;
      ctx.strokeRect(0, pageY, PAGE_W, PAGE_H);

      /* Subtle page number tag */
      ctx.fillStyle = palette.pageTag;
      ctx.font = `700 ${Math.round(12 / Math.min(1, scale))}px "JetBrains Mono", monospace`;
      ctx.fillText(`PAGE ${i + 1}`, 16, pageY + PAGE_H - 14);
    }

    /* Pasted images sit above the paper and below ink. */
    const draggedImage = imageDragRef.current;
    const noteImages = (activeNote?.images ?? []).map((image) =>
      draggedImage?.id === image.id ? draggedImage.draft : image
    );
    for (const imageItem of noteImages) {
      if (imageItem.y + imageItem.height < visTop || imageItem.y > visBottom) continue;
      let image = backgroundImagesRef.current.get(imageItem.dataUrl);
      if (!image) {
        image = new Image();
        backgroundImagesRef.current.set(imageItem.dataUrl, image);
        image.onload = () => setBackgroundRevision((revision) => revision + 1);
        image.src = imageItem.dataUrl;
      }
      if (image.complete && image.naturalWidth > 0) {
        ctx.drawImage(image, imageItem.x, imageItem.y, imageItem.width, imageItem.height);
      }
    }

    /* Text boxes */
    paintTextBoxes(ctx, activeNote?.texts ?? []);

    /* Strokes */
    for (const s of activeStrokes()) {
      paintStroke(ctx, s);
    }

    /* Selected image frame and resize handle. */
    const selectedImage = noteImages.find((image) => image.id === selectedImageId);
    if (selectedImage) {
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([7 / scale, 4 / scale]);
      ctx.strokeRect(selectedImage.x, selectedImage.y, selectedImage.width, selectedImage.height);
      ctx.setLineDash([]);
      const handleSize = 12 / scale;
      ctx.fillStyle = '#facc15';
      ctx.fillRect(selectedImage.x + selectedImage.width - handleSize / 2, selectedImage.y + selectedImage.height - handleSize / 2, handleSize, handleSize);
      ctx.restore();
    }

    /* Active lasso loop */
    if (tool === 'lasso' && lassoRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.fillStyle = 'rgba(168, 85, 247, 0.1)';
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

    /* Selected stroke bounding boxes */
    if (selectedStrokeIds.length > 0) {
      const selected = new Set(selectedStrokeIds);
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([6 / scale, 4 / scale]);
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const s of activeStrokes()) {
        if (!selected.has(s.id) || s.points.length === 0) continue;
        const b = strokeBounds(s);
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
      }
      if (minX !== Infinity) {
        ctx.strokeRect(minX - 10, minY - 10, maxX - minX + 20, maxY - minY + 20);
      }
      ctx.restore();
    }

    ctx.restore();
  }, [activeStrokes, activeNote?.title, activeNote?.pageBackgrounds, activeNote?.images, activeNote?.texts, layout, pageCount, paperStyle, paperTheme, selectedStrokeIds, selectedImageId, tool, setBackgroundRevision]);

  /* ---------- sizing & scroll tracking ---------- */

  const { spacerW, spacerH } = layout();

  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    ctxRef.current = canvas.getContext('2d');

    const resize = () => {
      const w = box.clientWidth;
      const h = box.clientHeight;
      if (w === 0 || h === 0) return;
      const rect = box.getBoundingClientRect();
      const displayScale = rect.width > 0 ? rect.width / w : 1;
      // webFrame zoom and Windows display scaling both enlarge CSS pixels.
      // Electron versions differ on whether devicePixelRatio already includes
      // webFrame zoom, so only add the app zoom when DPR does not appear to
      // include it. Cap the backing store scale to keep large windows sane.
      const deviceScale = window.devicePixelRatio || 1;
      const appZoom = getAppZoomFactor();
      const zoomAwareDpr = deviceScale >= appZoom * 0.9;
      const effectiveDpr = zoomAwareDpr ? deviceScale : deviceScale * appZoom;
      const dpr = Math.min(4, Math.max(1, effectiveDpr * displayScale));
      renderScaleRef.current = dpr;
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

  /* Redraw whenever note ink, images, page count, zoom, or selection changes */
  useEffect(() => {
    draw();
  }, [draw, activeNoteId, noteStrokes, historyIndex, pageCount, zoom, paperStyle, selectedStrokeIds, selectedImageId]);

  const saveViewport = useCallback((noteId = activeNoteId) => {
    const box = boxRef.current;
    if (!noteId || !box) return;
    const viewport = {
      scrollLeft: box.scrollLeft,
      scrollTop: box.scrollTop,
      zoom: useAppStore.getState().zoom,
    };
    restoredViewportRef.current = { noteId, key: `${viewport.scrollLeft}|${viewport.scrollTop}|${viewport.zoom}` };
    useAppStore.getState().saveNoteViewport(noteId, viewport);
  }, [activeNoteId]);

  const scheduleViewportSave = useCallback(() => {
    if (viewportSaveTimerRef.current) clearTimeout(viewportSaveTimerRef.current);
    viewportSaveTimerRef.current = setTimeout(() => {
      viewportSaveTimerRef.current = null;
      saveViewport();
    }, 180);
  }, [saveViewport]);

  useEffect(() => {
    const noteId = activeNoteId;
    const saved = activeNote?.viewport;
    const box = boxRef.current;
    if (!noteId || !box) return;
    const key = saved ? `${saved.scrollLeft}|${saved.scrollTop}|${saved.zoom}` : 'none';
    if (restoredViewportRef.current?.noteId === noteId && restoredViewportRef.current.key === key) return;
    if (viewportSaveTimerRef.current) {
      clearTimeout(viewportSaveTimerRef.current);
      viewportSaveTimerRef.current = null;
    }
    restoredViewportRef.current = { noteId, key };
    const frame = requestAnimationFrame(() => {
      box.scrollLeft = saved?.scrollLeft ?? 0;
      box.scrollTop = saved?.scrollTop ?? 0;
      scrollRef.current = { left: box.scrollLeft, top: box.scrollTop };
      if (saved) setZoom(saved.zoom);
      draw();
    });
    return () => cancelAnimationFrame(frame);
  }, [activeNoteId, activeNote?.viewport?.scrollLeft, activeNote?.viewport?.scrollTop, activeNote?.viewport?.zoom, draw, setZoom]);

  useEffect(() => () => {
    if (viewportSaveTimerRef.current) clearTimeout(viewportSaveTimerRef.current);
    saveViewport();
  }, [saveViewport]);

  useEffect(() => {
    scheduleViewportSave();
  }, [zoom, scheduleViewportSave]);

  const handleScroll = useCallback(() => {
    const box = boxRef.current;
    if (!box) return;
    scrollRef.current = { left: box.scrollLeft, top: box.scrollTop };
    scheduleViewportSave();
    const { scale } = layout();
    const centerWorldY = (box.scrollTop + box.clientHeight * 0.35 - PADDING - 190) / scale;
    const p = pageForY(centerWorldY);
    if (p !== currentPageRef.current) {
      currentPageRef.current = p;
      setCurrentPage(p);
      showPageNotice(p);
    }
    draw();
  }, [draw, layout, pageForY, scheduleViewportSave, showPageNotice]);

  const jumpToPage = useCallback(
    (pageIdx: number) => {
      const box = boxRef.current;
      if (!box) return;
      const { scale } = layout();
      const targetTop = Math.max(0, pageIdx * PITCH * scale);
      box.scrollTo({ top: targetTop, behavior: 'smooth' });
      const changedPage = pageIdx !== currentPageRef.current;
      currentPageRef.current = pageIdx;
      setCurrentPage(pageIdx);
      if (changedPage) showPageNotice(pageIdx);
    },
    [layout, showPageNotice]
  );

  /* ---------- pinch-to-zoom ---------- */
  useEffect(() => {
    let initialDistance = 0;
    let initialZoom = 1;
    let isPinching = false;
    let pendingZoom = 1;
    let frame = 0;
    let tapCandidate: {
      clientX: number;
      clientY: number;
      startedAt: number;
      maxMove: number;
      hadPopover: boolean;
      hadTextDraft: boolean;
      hitImage: boolean;
    } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        firstTouchStrokeIdRef.current = activeStrokeRef.current?.id ?? null;
        const touch = e.touches[0] as Touch & { touchType?: string };
        const helpers = touchPasteHelpersRef.current;
        if (touch.touchType !== 'stylus') {
          const point = helpers.toPage(touch.clientX, touch.clientY);
          tapCandidate = {
            clientX: touch.clientX,
            clientY: touch.clientY,
            startedAt: performance.now(),
            maxMove: 0,
            hadPopover: helpers.hasOpenPopover,
            hadTextDraft: helpers.hasTextDraft,
            hitImage: helpers.imageAtPoint(point) !== null,
          };
        } else {
          tapCandidate = null;
        }
      }
      if (e.touches.length === 2) {
        tapCandidate = null;
        isPinching = true;
        isPinchingRef.current = true;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        initialDistance = Math.hypot(dx, dy);
        initialZoom = useAppStore.getState().zoom;
        const box = boxRef.current;
        if (box) {
          const rect = box.getBoundingClientRect();
          const x = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
          const y = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
          scrollRef.current = { left: box.scrollLeft, top: box.scrollTop };
          const currentLayout = layoutRef.current();
          pinchAnchorRef.current = {
            x,
            y,
            worldX: (x - (currentLayout.spacerW - PAGE_W * currentLayout.scale) / 2 + box.scrollLeft) / currentLayout.scale,
            worldY: (y - PADDING - 190 + box.scrollTop) / currentLayout.scale,
          };
        }
        // A second finger turns any first-finger pan or stroke into a pinch.
        const activeStrokeId = activeStrokeRef.current?.id;
        const startedStrokeId = firstTouchStrokeIdRef.current;
        if (startedStrokeId) useAppStore.getState().removeStroke(startedStrokeId);
        if (activeStrokeId && activeStrokeId !== startedStrokeId) useAppStore.getState().removeStroke(activeStrokeId);
        activeStrokeRef.current = null;
        drawingRef.current = false;
        panRef.current = null;
        imageDragRef.current = null;
        shapeStartRef.current = null;
        e.preventDefault();
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (tapCandidate) {
        if (e.touches.length !== 1) {
          tapCandidate = null;
        } else {
          const touch = e.touches[0];
          tapCandidate.maxMove = Math.max(
            tapCandidate.maxMove,
            Math.hypot(touch.clientX - tapCandidate.clientX, touch.clientY - tapCandidate.clientY)
          );
          if (tapCandidate.maxMove >= 10) tapCandidate = null;
        }
      }
      if (!isPinching || e.touches.length !== 2) return;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const currentDistance = Math.hypot(dx, dy);
      const box = boxRef.current;
      const anchor = pinchAnchorRef.current;
      if (box && anchor) {
        const rect = box.getBoundingClientRect();
        anchor.x = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        anchor.y = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      }
      if (initialDistance > 0) {
        pendingZoom = Math.max(0.25, Math.min(4, initialZoom * (currentDistance / initialDistance)));
        if (!frame) {
          frame = requestAnimationFrame(() => {
            frame = 0;
            setZoom(pendingZoom);
          });
        }
      }
      e.preventDefault();
    };

    const onTouchEnd = (e: TouchEvent) => {
      const candidate = tapCandidate;
      if (e.touches.length === 0) tapCandidate = null;
      if (e.touches.length < 2) {
        isPinching = false;
        isPinchingRef.current = false;
        pinchAnchorRef.current = null;
        firstTouchStrokeIdRef.current = null;
        drawingRef.current = false;
        panRef.current = null;
      }
      if (
        e.type === 'touchend' &&
        e.touches.length === 0 &&
        candidate &&
        candidate.maxMove < 10 &&
        !candidate.hadPopover &&
        !candidate.hadTextDraft &&
        !candidate.hitImage
      ) {
        const helpers = touchPasteHelpersRef.current;
        const point = helpers.toPage(candidate.clientX, candidate.clientY);
        if (helpers.inPage(point)) {
          const { penMode: currentPenMode, tool: currentTool } = useAppStore.getState();
          const heldLongPress = performance.now() - candidate.startedAt >= 380;
          if (currentPenMode || currentTool === 'hand' || heldLongPress) {
            if (heldLongPress && !currentPenMode && currentTool !== 'hand') {
              const strokeId = activeStrokeRef.current?.id;
              if (strokeId) useAppStore.getState().removeStroke(strokeId);
              activeStrokeRef.current = null;
              shapeStartRef.current = null;
              lassoRef.current = [];
              if (straightenTimerRef.current) {
                clearTimeout(straightenTimerRef.current);
                straightenTimerRef.current = null;
              }
              helpers.draw();
            }
            // Call clipboard.read() synchronously in touchend so iOS/iPadOS
            // WebKit treats this finger tap as a user gesture and shows its
            // native Paste button.
            void helpers.pasteImageFromClipboard(point, { silentOnCancel: true });
          }
        }
      }
    };

    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [setZoom]);

  useLayoutEffect(() => {
    const anchor = pinchAnchorRef.current;
    const box = boxRef.current;
    if (!anchor || !box) return;
    scrollRef.current = { left: box.scrollLeft, top: box.scrollTop };
    const nextLayout = layout();
    const pageOffsetX = (nextLayout.spacerW - PAGE_W * nextLayout.scale) / 2;
    box.scrollLeft = Math.max(0, pageOffsetX + anchor.worldX * nextLayout.scale - anchor.x);
    box.scrollTop = Math.max(0, PADDING + 190 + anchor.worldY * nextLayout.scale - anchor.y);
    scrollRef.current = { left: box.scrollLeft, top: box.scrollTop };
  }, [zoom, layout]);

  /* ---------- keyboard shortcuts (Undo / Redo / Delete selection) ---------- */
  const handleUndoClick = useCallback(() => {
    if (toastAction) {
      const action = toastAction;
      setToast(null);
      setToastAction(null);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
      action.onClick();
      return;
    }
    const state = useAppStore.getState();
    const curCount = activeStrokes().length;
    console.log('[Canvas UI] Undo button clicked', {
      activeNoteId: state.activeNoteId,
      historyIndex: state.historyIndex,
      historyLength: state.history.length,
      currentStrokeCount: curCount,
    });
    const ok = undo();
    if (ok) {
      draw();
      showToast(`Undo (${useAppStore.getState().historyIndex + 1}/${useAppStore.getState().history.length})`);
    } else {
      showToast('Nothing to undo');
    }
  }, [activeStrokes, undo, draw, showToast, toastAction]);

  const handleRedoClick = useCallback(() => {
    const state = useAppStore.getState();
    const curCount = activeStrokes().length;
    console.log('[Canvas UI] Redo button clicked', {
      activeNoteId: state.activeNoteId,
      historyIndex: state.historyIndex,
      historyLength: state.history.length,
      currentStrokeCount: curCount,
    });
    const ok = redo();
    if (ok) {
      draw();
      showToast(`Redo (${useAppStore.getState().historyIndex + 1}/${useAppStore.getState().history.length})`);
    } else {
      showToast('Nothing to redo');
    }
  }, [activeStrokes, redo, draw, showToast]);

  const deleteSelection = useCallback(() => {
    const sel = new Set(useAppStore.getState().selectedStrokeIds);
    if (sel.size === 0) return;
    const next = activeStrokes().filter((s) => !sel.has(s.id));
    setStrokes(next);
    setSelectedStrokeIds([]);
    pushHistory(next);
    draw();
  }, [activeStrokes, setStrokes, setSelectedStrokeIds, pushHistory, draw]);

  const duplicateSelection = useCallback(() => {
    const sel = new Set(useAppStore.getState().selectedStrokeIds);
    if (sel.size === 0) return;
    const current = activeStrokes();
    const copies: Stroke[] = [];
    const newIds: string[] = [];
    for (const s of current) {
      if (!sel.has(s.id)) continue;
      const nid = newStrokeId();
      newIds.push(nid);
      copies.push({
        ...s,
        id: nid,
        points: s.points.map((p) => ({ x: p.x + 24, y: p.y + 24 })),
      });
    }
    const next = [...current, ...copies];
    setStrokes(next);
    setSelectedStrokeIds(newIds);
    pushHistory(next);
    draw();
  }, [activeStrokes, setStrokes, setSelectedStrokeIds, pushHistory, draw]);

  const recolorSelection = useCallback((color: string) => {
    const sel = new Set(useAppStore.getState().selectedStrokeIds);
    if (sel.size === 0) return;
    const next = activeStrokes().map((s) => (sel.has(s.id) ? { ...s, color } : s));
    setStrokes(next);
    pushHistory(next);
    draw();
  }, [activeStrokes, setStrokes, pushHistory, draw]);

  const deleteSelectedImage = useCallback(() => {
    if (!activeNoteId || !selectedImageId) return;
    const images = useAppStore.getState().notes.find((note) => note.id === activeNoteId)?.images ?? [];
    updateNote(activeNoteId, { images: images.filter((image) => image.id !== selectedImageId) });
    setSelectedImage(null);
    showToast('Image removed');
  }, [activeNoteId, selectedImageId, setSelectedImage, showToast, updateNote]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const zoomIn = mod && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd');
      const zoomOut = mod && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract');
      if (zoomIn || zoomOut) {
        e.preventDefault();
        changeZoom(zoomIn ? 0.1 : -0.1);
      } else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoClick();
      } else if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        handleRedoClick();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedImageId) {
        e.preventDefault();
        deleteSelectedImage();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedStrokeIds.length > 0) {
        e.preventDefault();
        deleteSelection();
      } else if (e.key === 'Escape') {
        setOpenPopover(null);
        setSelectedStrokeIds([]);
        setTextDraft(null);
      } else if (!mod && !e.altKey) {
        const key = e.key.toLowerCase();
        const toolMap: Record<string, ToolId> = {
          '1': 'pen', p: 'pen',
          '2': 'pencil', b: 'pencil',
          '3': 'highlighter', h: 'highlighter',
          '4': 'eraser', e: 'eraser',
          '5': 'lasso', l: 'lasso',
          '6': 'shapes', s: 'shapes',
          '7': 'text', t: 'text',
          '8': 'hand',
        };
        if (toolMap[key]) {
          e.preventDefault();
          setTool(toolMap[key]);
        } else if (e.code === 'Space' && !e.repeat && tool !== 'hand') {
          e.preventDefault();
          spaceToolRestoreRef.current = tool;
          setTool('hand');
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceToolRestoreRef.current) {
        setTool(spaceToolRestoreRef.current);
        spaceToolRestoreRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndoClick, handleRedoClick, deleteSelection, deleteSelectedImage, selectedImageId, selectedStrokeIds.length, setSelectedStrokeIds, changeZoom, setTool, tool]);

  const addImageFile = useCallback(async (file: File, targetPoint?: PagePoint & { page: number }) => {
    if (!file.type.startsWith('image/') || !activeNoteId) return;
    try {
      const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read image'));
        reader.onerror = () => reject(reader.error ?? new Error('Could not read image'));
        reader.readAsDataURL(file);
      });
      const bitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('This image could not be opened'));
        image.src = source;
      });
      const maxPixels = 1800;
      const factor = Math.min(1, maxPixels / Math.max(bitmap.naturalWidth, bitmap.naturalHeight));
      const scaled = document.createElement('canvas');
      scaled.width = Math.max(1, Math.round(bitmap.naturalWidth * factor));
      scaled.height = Math.max(1, Math.round(bitmap.naturalHeight * factor));
      const scaledContext = scaled.getContext('2d');
      if (!scaledContext) throw new Error('Could not prepare image');
      scaledContext.drawImage(bitmap, 0, 0, scaled.width, scaled.height);
      let hasTransparency = false;
      const pixels = scaledContext.getImageData(0, 0, scaled.width, scaled.height).data;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 255) { hasTransparency = true; break; }
      }
      const dataUrl = scaled.toDataURL(hasTransparency ? 'image/png' : 'image/jpeg', 0.86);
      const center = targetPoint ?? (boxRef.current
        ? (() => { const r = boxRef.current!.getBoundingClientRect(); return toPage(r.left + r.width / 2, r.top + r.height / 2); })()
        : { x: PAGE_W / 2, y: currentPage * PITCH + PAGE_H / 2, page: currentPage });
      const fit = Math.min(1, (PAGE_W * 0.82) / bitmap.naturalWidth, (PAGE_H * 0.58) / bitmap.naturalHeight);
      const width = Math.max(1, bitmap.naturalWidth * fit);
      const height = Math.max(1, bitmap.naturalHeight * fit);
      const pageTop = center.page * PITCH;
      const image: NoteImage = {
        id: newStrokeId(), name: file.name || 'Pasted image', dataUrl,
        x: Math.max(0, Math.min(PAGE_W - width, center.x - width / 2)),
        y: pageTop + Math.max(0, Math.min(PAGE_H - height, center.y - pageTop - height / 2)),
        width: Math.min(PAGE_W, width), height: Math.min(PAGE_H, height),
      };
      const latest = useAppStore.getState().notes.find((note) => note.id === activeNoteId);
      updateNote(activeNoteId, { images: [...(latest?.images ?? []), image] });
      setSelectedStrokeIds([]);
      setSelectedImage(image.id);
      showToast('Image added · drag to move, corner to resize');
    } catch (error) {
      console.error('[Canvas] image insert failed:', error);
      showToast('Could not add that image');
    }
  }, [activeNoteId, currentPage, setSelectedImage, setSelectedStrokeIds, showToast, toPage, updateNote]);

  const pasteImageFromClipboard = useCallback(async (
    targetPoint?: PagePoint & { page: number },
    options?: { silentOnCancel?: boolean }
  ) => {
    if (!navigator.clipboard?.read) {
      if (!options?.silentOnCancel) {
        showToast('Clipboard access is unavailable here. Use Import course file instead.');
      }
      return;
    }
    try {
      // Call read() directly from a synchronous user gesture (button click or
      // finger touchend). On iOS/iPadOS WebKit this opens the native Paste
      // button; the promise resolves only after the user taps Paste.
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((value) => value.startsWith('image/'));
        if (!type) continue;
        const blob = await item.getType(type);
        const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/svg+xml' ? 'svg' : 'jpg';
        await addImageFile(new File([blob], `pasted-image.${extension}`, { type }), targetPoint);
        setOpenPopover(null);
        return;
      }
      showToast('No image found on the clipboard. Copy an image first.');
    } catch (error) {
      // iOS/iPadOS rejects the read with AbortError or NotAllowedError when the
      // user dismisses the native Paste button.
      if (
        error instanceof DOMException &&
        (error.name === 'AbortError' || (options?.silentOnCancel && error.name === 'NotAllowedError'))
      ) {
        return;
      }
      console.error('[Canvas] clipboard image paste failed:', error);
      showToast('Clipboard access was blocked. Try Paste image again or import the image.');
    }
  }, [addImageFile, showToast]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const imageFile = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
      if (!imageFile) return;
      event.preventDefault();
      void addImageFile(imageFile);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addImageFile]);

  const imageAtPoint = useCallback((p: PagePoint) => {
    const id = useAppStore.getState().activeNoteId;
    const images = useAppStore.getState().notes.find((note) => note.id === id)?.images ?? [];
    return [...images].reverse().find((image) => p.x >= image.x && p.x <= image.x + image.width && p.y >= image.y && p.y <= image.y + image.height) ?? null;
  }, []);

  touchPasteHelpersRef.current = {
    toPage,
    inPage,
    imageAtPoint,
    pasteImageFromClipboard,
    draw,
    hasOpenPopover: openPopover !== null,
    hasTextDraft: textDraft !== null,
  };

  /* ---------- pointer drawing / erasing / lasso / shapes / hand ---------- */

  const selectionBounds = useCallback(() => {
    const sel = new Set(useAppStore.getState().selectedStrokeIds);
    if (sel.size === 0) return null;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const s of activeStrokes()) {
      if (!sel.has(s.id) || s.points.length === 0) continue;
      const b = strokeBounds(s);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    if (minX === Infinity) return null;
    return { x: minX - 10, y: minY - 10, w: maxX - minX + 20, h: maxY - minY + 20 };
  }, [activeStrokes]);

  const eraseAt = useCallback(
    (p: PagePoint & { page: number }) => {
      const state = useAppStore.getState();
      const strokes = activeStrokes();
      const radius = Math.max(state.penWidth, 2) * 3 + 8;
      const next = strokes.filter(
        (s) => !s.points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < radius)
      );
      if (next.length !== strokes.length) {
        erasedChangedRef.current = true;
        state.setStrokes(next);
        state.setSelectedStrokeIds([]);
        draw();
      }
    },
    [activeStrokes, draw]
  );

  const startStroke = useCallback(
    (e: CanvasInputEvent) => {
      setOpenPopover(null);
      if (('isPrimary' in e && !e.isPrimary) || e.button !== 0) return;
      const nativeEvent = 'nativeEvent' in e ? e.nativeEvent : e;
      const targetIsCanvas = nativeEvent.target === canvasRef.current;
      const p = toPage(
        targetIsCanvas ? nativeEvent.offsetX : e.clientX,
        targetIsCanvas ? nativeEvent.offsetY : e.clientY,
        targetIsCanvas
      );

      if (tool === 'hand') {
        drawingRef.current = true;
        if ('pointerId' in e && 'currentTarget' in e) e.currentTarget.setPointerCapture(e.pointerId);
        panRef.current = {
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: boxRef.current?.scrollLeft ?? 0,
          scrollTop: boxRef.current?.scrollTop ?? 0,
        };
        return;
      }

      const pointerType = 'pointerType' in e ? e.pointerType : 'mouse';
      if (pointerType !== 'pen') {
        const image = imageAtPoint(p);
        if (image) {
          const { scale } = layout();
          const handle = 18 / scale;
          const selected = selectedImageRef.current === image.id;
          const mode = selected && p.x >= image.x + image.width - handle && p.y >= image.y + image.height - handle ? 'resize' : 'move';
          drawingRef.current = true;
          if ('pointerId' in e && 'currentTarget' in e) e.currentTarget.setPointerCapture(e.pointerId);
          setSelectedStrokeIds([]);
          setSelectedImage(image.id);
          imageDragRef.current = { id: image.id, mode, start: { x: p.x, y: p.y }, original: { ...image }, draft: { ...image }, changed: false };
          draw();
          return;
        }
        setSelectedImage(null);
      }

      if (!inPage(p)) {
        return;
      }
      if ('pointerId' in e && 'currentTarget' in e) e.currentTarget.setPointerCapture(e.pointerId);
      drawingRef.current = true;

      if (tool === 'text') {
        drawingRef.current = false;
        const existing = (activeNote?.texts ?? []).find(
          (t) => p.x >= t.x - 10 && p.x <= t.x + 260 && p.y >= t.y - 8 && p.y <= t.y + t.fontSize * 3
        );
        if (existing) {
          setTextDraft({ ...existing });
        } else {
          setTextDraft({ x: p.x, y: p.y, text: '', color: penColor, fontSize: Math.max(16, Math.round(penWidth * 2.5)) });
        }
        return;
      }

      if (tool === 'lasso') {
        const box = selectionBounds();
        if (box && p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) {
          lassoDragRef.current = { lastX: p.x, lastY: p.y, moved: false };
          return;
        }
        setSelectedStrokeIds([]);
        lassoRef.current = [{ x: p.x, y: p.y }];
        draw();
        return;
      }

      if (tool === 'eraser') {
        erasedChangedRef.current = false;
        eraseAt(p);
        return;
      }

      if (tool === 'shapes') {
        shapeStartRef.current = { x: p.x, y: p.y };
        const stroke = createStroke(penColor, penWidth, [{ x: p.x, y: p.y }, { x: p.x, y: p.y }], strokeStyle);
        activeStrokeRef.current = stroke;
        useAppStore.getState().addStroke(stroke);
        draw();
        return;
      }

      const width =
        tool === 'highlighter'
          ? Math.max(4, penWidth * (HIGHLIGHTER_WIDTH / 8))
          : tool === 'pencil'
            ? Math.max(1, penWidth * 0.65)
            : penWidth;
      const stroke = createStroke(penColor, width, [{ x: p.x, y: p.y }], strokeStyle);
      activeStrokeRef.current = stroke;
      useAppStore.getState().addStroke(stroke);
      if (pointerType === 'pen') {
        straightLineStartRef.current = { x: p.x, y: p.y };
        straightLineArmedRef.current = false;
        straightLineSnappedRef.current = false;
        if (straightenTimerRef.current) clearTimeout(straightenTimerRef.current);
        straightenTimerRef.current = setTimeout(() => {
          const current = activeStrokeRef.current;
          if (!current) return;
          const movement = Math.hypot(current.points[current.points.length - 1].x - current.points[0].x, current.points[current.points.length - 1].y - current.points[0].y);
          if (current.points.length === 1 || (current.points.length <= 2 && movement < 36)) straightLineArmedRef.current = true;
          else if (isNearlyStraight(current.points)) {
            current.points = [current.points[0], current.points[current.points.length - 1]];
            straightLineSnappedRef.current = true;
            straightLineArmedRef.current = false;
            useAppStore.getState().replaceStroke(current.id, { ...current });
            draw();
          }
        }, 560);
      }
      draw();
    },
    [draw, eraseAt, imageAtPoint, inPage, layout, penColor, penWidth, selectionBounds, setSelectedImage, setSelectedStrokeIds, strokeStyle, toPage, tool]
  );

  const moveStroke = useCallback(
    (e: CanvasInputEvent) => {
      if (!drawingRef.current) return;

      const handPointer = !('pointerType' in e) || e.pointerType === 'touch' || e.pointerType === 'mouse';
      if ((tool === 'hand' || (penMode && handPointer)) && panRef.current) {
        const box = boxRef.current;
        if (!box) return;
        const dx = e.clientX - panRef.current.startX;
        const dy = e.clientY - panRef.current.startY;
        box.scrollLeft = panRef.current.scrollLeft - dx;
        box.scrollTop = panRef.current.scrollTop - dy;
        return;
      }

      const nativeEvent = 'nativeEvent' in e ? e.nativeEvent : e;
      const targetIsCanvas = nativeEvent.target === canvasRef.current;
      const p = toPage(
        targetIsCanvas ? nativeEvent.offsetX : e.clientX,
        targetIsCanvas ? nativeEvent.offsetY : e.clientY,
        targetIsCanvas
      );

      const imageDrag = imageDragRef.current;
      if (imageDrag) {
        const original = imageDrag.original;
        const pageTop = Math.floor(original.y / PITCH) * PITCH;
        let draft: NoteImage;
        if (imageDrag.mode === 'move') {
          draft = {
            ...original,
            x: Math.max(0, Math.min(PAGE_W - original.width, original.x + p.x - imageDrag.start.x)),
            y: pageTop + Math.max(0, Math.min(PAGE_H - original.height, original.y - pageTop + p.y - imageDrag.start.y)),
          };
        } else {
          const ratio = original.width / original.height;
          const dx = p.x - imageDrag.start.x;
          const dy = p.y - imageDrag.start.y;
          const width = Math.max(64, Math.min(PAGE_W - original.x, PAGE_H * ratio, original.width + (Math.abs(dx) >= Math.abs(dy * ratio) ? dx : dy * ratio)));
          draft = { ...original, width, height: width / ratio };
          if (draft.height > PAGE_H - (original.y - pageTop)) {
            draft.height = PAGE_H - (original.y - pageTop);
            draft.width = draft.height * ratio;
          }
        }
        imageDrag.draft = draft;
        imageDrag.changed = Math.abs(draft.x - original.x) > 0.1 || Math.abs(draft.y - original.y) > 0.1 || Math.abs(draft.width - original.width) > 0.1;
        draw();
        return;
      }

      if (tool === 'text') {
        drawingRef.current = false;
        const existing = (activeNote?.texts ?? []).find(
          (t) => p.x >= t.x - 10 && p.x <= t.x + 260 && p.y >= t.y - 8 && p.y <= t.y + t.fontSize * 3
        );
        if (existing) {
          setTextDraft({ ...existing });
        } else {
          setTextDraft({ x: p.x, y: p.y, text: '', color: penColor, fontSize: Math.max(16, Math.round(penWidth * 2.5)) });
        }
        return;
      }

      if (tool === 'lasso') {
        if (lassoDragRef.current) {
          const dx = p.x - lassoDragRef.current.lastX;
          const dy = p.y - lassoDragRef.current.lastY;
          if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
            lassoDragRef.current.moved = true;
            lassoDragRef.current.lastX = p.x;
            lassoDragRef.current.lastY = p.y;
            const sel = new Set(useAppStore.getState().selectedStrokeIds);
            const movedStrokes = activeStrokes().map((s) =>
              sel.has(s.id)
                ? { ...s, points: s.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) }
                : s
            );
            useAppStore.getState().setStrokes(movedStrokes);
            draw();
          }
          return;
        }
        lassoRef.current.push({ x: p.x, y: p.y });
        draw();
        return;
      }

      if (tool === 'eraser') {
        eraseAt(p);
        return;
      }

      if (tool === 'shapes' && activeStrokeRef.current && shapeStartRef.current) {
        const pts = buildShapePoints(shapeKind, shapeStartRef.current, { x: p.x, y: p.y });
        activeStrokeRef.current = { ...activeStrokeRef.current, points: pts };
        useAppStore.getState().replaceStroke(activeStrokeRef.current.id, activeStrokeRef.current);
        draw();
        return;
      }

      if (!activeStrokeRef.current) return;
      const penPointer = 'pointerType' in e && e.pointerType === 'pen';
      const pts = activeStrokeRef.current.points;
      const last = pts[pts.length - 1];
      if (last && Math.hypot(p.x - last.x, p.y - last.y) < 0.8) return;
      if (penPointer && straightLineSnappedRef.current && straightLineStartRef.current) {
        activeStrokeRef.current.points = [straightLineStartRef.current, { x: p.x, y: p.y }];
      } else if (penPointer && straightLineArmedRef.current && straightLineStartRef.current) {
        activeStrokeRef.current.points = [straightLineStartRef.current, { x: p.x, y: p.y }];
        straightLineArmedRef.current = false;
        straightLineSnappedRef.current = true;
      } else {
        pts.push({ x: p.x, y: p.y });
      }
      if (penPointer && !straightLineSnappedRef.current) {
        if (straightenTimerRef.current) clearTimeout(straightenTimerRef.current);
        straightenTimerRef.current = setTimeout(() => {
          const current = activeStrokeRef.current;
          if (current && isNearlyStraight(current.points)) {
            current.points = [current.points[0], current.points[current.points.length - 1]];
            straightLineSnappedRef.current = true;
            useAppStore.getState().replaceStroke(current.id, { ...current });
            draw();
          }
        }, 560);
      }
      useAppStore.getState().replaceStroke(activeStrokeRef.current.id, {
        ...activeStrokeRef.current,
      });
      draw();
    },
    [activeStrokes, draw, eraseAt, penMode, shapeKind, toPage, tool]
  );

  const endStroke = useCallback(() => {
    if (!drawingRef.current) return;
    drawingRef.current = false;

    if (tool === 'hand' || panRef.current) {
      panRef.current = null;
      return;
    }

    if (imageDragRef.current) {
      const drag = imageDragRef.current;
      imageDragRef.current = null;
      if (drag.changed && activeNoteId) {
        const images = useAppStore.getState().notes.find((note) => note.id === activeNoteId)?.images ?? [];
        updateNote(activeNoteId, { images: images.map((image) => image.id === drag.id ? drag.draft : image) });
      }
      draw();
      return;
    }

    if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
      if (straightenTimerRef.current) clearTimeout(straightenTimerRef.current);
      straightenTimerRef.current = null;
      straightLineStartRef.current = null;
      straightLineArmedRef.current = false;
      straightLineSnappedRef.current = false;
    }

    if (tool === 'lasso') {
      if (lassoDragRef.current) {
        if (lassoDragRef.current.moved) {
          pushHistory(activeStrokes());
        }
        lassoDragRef.current = null;
        draw();
        return;
      }
      if (lassoRef.current.length > 2) {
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
      draw();
      return;
    }

    if (tool === 'eraser') {
      if (erasedChangedRef.current) {
        pushHistory(activeStrokes());
        erasedChangedRef.current = false;
      }
      draw();
      useAppStore.getState().setTool('pen');
      return;
    }

    activeStrokeRef.current = null;
    shapeStartRef.current = null;
    pushHistory(activeStrokes());
    maybeAddPage();
    draw();
  }, [activeNoteId, activeStrokes, draw, maybeAddPage, pushHistory, setSelectedImage, tool, updateNote]);

  useEffect(() => {
    const onMouseMove = (event: MouseEvent) => {
      if (drawingRef.current) moveStroke(event);
    };
    const onMouseUp = () => endStroke();
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [endStroke, moveStroke]);

  /* ---------- exports / imports / page actions ---------- */

  const exportCurrentPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    const safeTitle = (activeNote?.title || 'note').replace(/[^a-z0-9_-]/gi, '_');
    link.download = `${safeTitle}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    setOpenPopover(null);
    showToast('View exported as PNG');
  };

  const commitTextDraft = useCallback(() => {
    if (!textDraft || !activeNoteId) {
      setTextDraft(null);
      return;
    }
    const trimmed = textDraft.text.trim();
    const existing = activeNote?.texts ?? [];
    let nextTexts: TextBox[];
    if (textDraft.id) {
      nextTexts = trimmed
        ? existing.map((t) => (t.id === textDraft.id ? { ...t, text: textDraft.text, color: textDraft.color, fontSize: textDraft.fontSize } : t))
        : existing.filter((t) => t.id !== textDraft.id);
    } else if (trimmed) {
      nextTexts = [
        ...existing,
        {
          id: newStrokeId(),
          x: textDraft.x,
          y: textDraft.y,
          text: textDraft.text,
          color: textDraft.color,
          fontSize: textDraft.fontSize,
        },
      ];
    } else {
      nextTexts = existing;
    }
    updateNote(activeNoteId, { texts: nextTexts });
    setTextDraft(null);
  }, [textDraft, activeNoteId, activeNote?.texts, updateNote]);

  const renderPageOffscreen = async (pageIndex: number) => {
    const offscreen = document.createElement('canvas');
    offscreen.width = PAGE_W;
    offscreen.height = PAGE_H;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return offscreen;
    const palette = PAPER_PALETTES[paperTheme];
    const py = pageIndex * PITCH;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    const backgroundUrl = activeNote?.pageBackgrounds?.[pageIndex];
    if (backgroundUrl) {
      let image = backgroundImagesRef.current.get(backgroundUrl);
      if (!image) {
        image = new Image();
        backgroundImagesRef.current.set(backgroundUrl, image);
        image.src = backgroundUrl;
      }
      if (!image.complete && 'decode' in image) await image.decode().catch(() => undefined);
      if (image.naturalWidth > 0) ctx.drawImage(image, 0, 0, PAGE_W, PAGE_H);
    } else {
      paintPaperPattern(ctx, 0, 1);
    }
    ctx.save();
    ctx.translate(0, -py);
    for (const noteImage of activeNote?.images ?? []) {
      if (noteImage.y + noteImage.height < py || noteImage.y > py + PAGE_H) continue;
      let image = backgroundImagesRef.current.get(noteImage.dataUrl);
      if (!image) {
        image = new Image();
        backgroundImagesRef.current.set(noteImage.dataUrl, image);
        image.src = noteImage.dataUrl;
      }
      if (!image.complete && 'decode' in image) await image.decode().catch(() => undefined);
      if (image.naturalWidth > 0) ctx.drawImage(image, noteImage.x, noteImage.y, noteImage.width, noteImage.height);
    }
    paintTextBoxes(ctx, activeNote?.texts ?? []);
    for (const s of activeStrokes()) paintStroke(ctx, s);
    ctx.restore();
    return offscreen;
  };

  const exportPdf = async () => {
    setOpenPopover(null);
    showToast('Building PDF…');
    const pages: HTMLCanvasElement[] = [];
    for (let i = 0; i < pageCount; i++) {
      pages.push(await renderPageOffscreen(i));
    }
    const blob = buildPdfFromPageCanvases(pages);
    const link = document.createElement('a');
    const safeTitle = (activeNote?.title || 'note').replace(/[^a-z0-9_-]/gi, '_');
    link.download = `${safeTitle}.pdf`;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
    showToast(`Exported ${pageCount} page(s) as PDF`);
  };

  const exportFullPagesPng = async () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = PAGE_W;
    offscreen.height = pageCount * PAGE_H + Math.max(0, pageCount - 1) * PAGE_GAP;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    const palette = PAPER_PALETTES[paperTheme];
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);
    const backgrounds = activeNote?.pageBackgrounds ?? [];
    for (let i = 0; i < pageCount; i++) {
      const py = i * PITCH;
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, py, PAGE_W, PAGE_H);
      const backgroundUrl = backgrounds[i];
      if (backgroundUrl) {
        let image = backgroundImagesRef.current.get(backgroundUrl);
        if (!image) {
          image = new Image();
          backgroundImagesRef.current.set(backgroundUrl, image);
          image.src = backgroundUrl;
        }
        if (!image.complete && 'decode' in image) await image.decode().catch(() => undefined);
        if (image.naturalWidth > 0) ctx.drawImage(image, 0, py, PAGE_W, PAGE_H);
      } else paintPaperPattern(ctx, py, 1);
    }
    for (const noteImage of activeNote?.images ?? []) {
      let image = backgroundImagesRef.current.get(noteImage.dataUrl);
      if (!image) {
        image = new Image();
        backgroundImagesRef.current.set(noteImage.dataUrl, image);
        image.src = noteImage.dataUrl;
      }
      if (!image.complete && 'decode' in image) await image.decode().catch(() => undefined);
      if (image.naturalWidth > 0) ctx.drawImage(image, noteImage.x, noteImage.y, noteImage.width, noteImage.height);
    }
    paintTextBoxes(ctx, activeNote?.texts ?? []);
    for (const s of activeStrokes()) {
      paintStroke(ctx, s);
    }
    const link = document.createElement('a');
    const safeTitle = (activeNote?.title || 'note').replace(/[^a-z0-9_-]/gi, '_');
    link.download = `${safeTitle}-all-pages.png`;
    link.href = offscreen.toDataURL('image/png');
    link.click();
    setOpenPopover(null);
    showToast(`Exported ${pageCount} page(s) as PNG`);
  };

  const exportNotability = async () => {
    if (!activeNote) return;
    setOpenPopover(null);
    if (window.api?.notabilityExport && window.api?.notabilitySaveExport) {
      try {
        const zip = await window.api.notabilityExport([activeNote]);
        if (zip && zip.length > 0) {
          const filename = `${(activeNote.title || 'note').replace(/[^a-z0-9_-]/gi, '_')}.note`;
          const res = await window.api.notabilitySaveExport({ buffer: zip, filename });
          if (res?.ok) showToast('Exported .note');
        }
      } catch (err) {
        console.error('[Canvas] .note export failed:', err);
        showToast('Export failed');
      }
      return;
    }
    showToast('.note export requires desktop Electron app');
  };

  const exportJson = () => {
    if (!activeNote) return;
    const data = new Blob(
      [JSON.stringify({ title: activeNote.title, paperStyle, pageCount, strokes: activeNote.strokes, images: activeNote.images ?? [] }, null, 2)],
      { type: 'application/json' }
    );
    const link = document.createElement('a');
    link.download = `${(activeNote.title || 'note').replace(/[^a-z0-9_-]/gi, '_')}.json`;
    link.href = URL.createObjectURL(data);
    link.click();
    setOpenPopover(null);
    showToast('JSON exported');
  };

  const copySummary = async () => {
    if (!activeNote) return;
    const summary = `${activeNote.title} — ${pageCount} page(s), ${activeNote.strokes.length} strokes`;
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Copied note summary');
    } catch {
      showToast(summary);
    }
    setOpenPopover(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.note')) {
        const { dataUrl, pageBackgrounds } = await importCourseFile(file);
        const fileTitle = file.name.replace(/\.[^.]+$/, '') || 'Imported Course File';
        const isEmptyDraft = !!activeNote &&
          Array.isArray(activeNote.strokes) && activeNote.strokes.length === 0 &&
          !(Array.isArray(activeNote.texts) && activeNote.texts.length) &&
          !(Array.isArray(activeNote.images) && activeNote.images.length) &&
          !(Array.isArray(activeNote.pageBackgrounds) && activeNote.pageBackgrounds.length) &&
          !activeNote.attachment;
        // Reuse an empty note the user just opened; creating a second note here
        // left an orphaned "Untitled Note" beside every imported PDF.
        const id = isEmptyDraft ? activeNote.id : addNote({ title: fileTitle, folderId: activeNote?.folderId ?? null });
        const title = isEmptyDraft && activeNote.title !== 'Untitled Note' ? activeNote.title : fileTitle;
        const attachment = { name: file.name, type: file.type || 'application/octet-stream', dataUrl };
        updateNote(id, { title, attachment, pageBackgrounds, pageCount: pageBackgrounds.length });
        // updateNote writes the full note (including any existing content) to
        // local storage. Await a final write so a brand-new draft cannot race
        // the initial createNote metadata write.
        const importedNote = useAppStore.getState().notes.find((note) => note.id === id);
        if (importedNote) await db.saveNote({ ...importedNote, title, attachment, pageBackgrounds, pageCount: pageBackgrounds.length });
        setOpenPopover(null);
        showToast(`Imported "${file.name}"`);
        return;
      }
      const buffer = await file.arrayBuffer();
      const decoded = window.api?.notabilityImport
        ? await window.api.notabilityImport(buffer)
        : decodeNoteFile(buffer);
      const first = decoded.notes?.[0];
      if (!first) {
        showToast('No strokes found in .note file');
        return;
      }
      const newId = addNote({
        title: first.title || file.name.replace(/\.note$/i, '') || 'Imported Note',
        folderId: activeNote?.folderId ?? null,
      });
      setStrokes(first.strokes ?? []);
      initHistory(first.strokes ?? []);
      void db.saveNote({
        id: newId,
        title: first.title || file.name.replace(/\.note$/i, ''),
        strokes: first.strokes ?? [],
        folderId: activeNote?.folderId ?? null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
      setOpenPopover(null);
      showToast(`Imported "${file.name}"`);
    } catch (err) {
      console.error('[Canvas] import failed:', err);
      showToast(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleAddPage = () => {
    const next = pageCount + 1;
    setPageCount(next);
    if (activeNoteId) updateNote(activeNoteId, { pageCount: next });
    setTimeout(() => jumpToPage(next - 1), 40);
    showToast(`Added Page ${next}`);
  };

  const handleDuplicatePage = (pageIdx: number) => {
    if (!activeNoteId || !activeNote) return;
    const insertIndex = pageIdx + 1;
    const currentStrokes = cloneStrokes(activeStrokes());
    const pageStrokes = currentStrokes.filter((stroke) => stroke.points.some((point) => Math.floor(point.y / PITCH) === pageIdx));
    const shiftedStrokes = currentStrokes.map((stroke) => ({
      ...stroke,
      points: stroke.points.map((point) => Math.floor(point.y / PITCH) >= insertIndex ? { ...point, y: point.y + PITCH } : point),
    }));
    const duplicateStrokes = cloneStrokes(pageStrokes).map((stroke) => ({
      ...stroke,
      id: newStrokeId(),
      points: stroke.points.map((point) => ({ ...point, y: point.y + PITCH })),
    }));
    const currentImages = (activeNote.images ?? []).map((image) => ({ ...image }));
    const shiftedImages = currentImages.map((image) => Math.floor(image.y / PITCH) >= insertIndex ? { ...image, y: image.y + PITCH } : image);
    const duplicateImages = currentImages
      .filter((image) => Math.floor(image.y / PITCH) === pageIdx)
      .map((image) => ({ ...image, id: newStrokeId(), y: image.y + PITCH }));
    const pageBackgrounds = activeNote.pageBackgrounds?.slice();
    if (pageBackgrounds) pageBackgrounds.splice(insertIndex, 0, pageBackgrounds[pageIdx]);
    const nextStrokes = [...shiftedStrokes, ...duplicateStrokes];
    setStrokes(nextStrokes);
    pushHistory(nextStrokes);
    setPageCount((count) => count + 1);
    updateNote(activeNoteId, {
      pageCount: pageCount + 1,
      images: [...shiftedImages, ...duplicateImages],
      pageBackgrounds,
    });
    currentPageRef.current = insertIndex;
    setCurrentPage(insertIndex);
    setTimeout(() => jumpToPage(insertIndex), 40);
    showToast(`Duplicated Page ${pageIdx + 1}`);
  };

  const handleMovePage = (fromIndex: number, toIndex: number) => {
    if (!activeNoteId || !activeNote || fromIndex === toIndex || toIndex < 0 || toIndex >= pageCount) return;
    const mapY = (y: number) => {
      const pageIndex = Math.max(0, Math.floor(y / PITCH));
      let nextIndex = pageIndex;
      if (pageIndex === fromIndex) nextIndex = toIndex;
      else if (fromIndex < toIndex && pageIndex > fromIndex && pageIndex <= toIndex) nextIndex = pageIndex - 1;
      else if (toIndex < fromIndex && pageIndex >= toIndex && pageIndex < fromIndex) nextIndex = pageIndex + 1;
      return y + (nextIndex - pageIndex) * PITCH;
    };
    const nextStrokes = cloneStrokes(activeStrokes()).map((stroke) => ({
      ...stroke,
      points: stroke.points.map((point) => ({ ...point, y: mapY(point.y) })),
    }));
    const images = (activeNote.images ?? []).map((image) => ({ ...image, y: mapY(image.y) }));
    const pageBackgrounds = activeNote.pageBackgrounds?.slice();
    if (pageBackgrounds) {
      const [background] = pageBackgrounds.splice(fromIndex, 1);
      pageBackgrounds.splice(toIndex, 0, background);
    }
    setStrokes(nextStrokes);
    pushHistory(nextStrokes);
    updateNote(activeNoteId, { images, pageBackgrounds });
    if (currentPageRef.current === fromIndex) currentPageRef.current = toIndex;
    else if (fromIndex < toIndex && currentPageRef.current > fromIndex && currentPageRef.current <= toIndex) currentPageRef.current -= 1;
    else if (toIndex < fromIndex && currentPageRef.current >= toIndex && currentPageRef.current < fromIndex) currentPageRef.current += 1;
    setCurrentPage(currentPageRef.current);
    setTimeout(() => jumpToPage(currentPageRef.current), 40);
    showToast(`Moved Page ${fromIndex + 1} to ${toIndex + 1}`);
  };

  const handleClearPage = (pageIdx: number) => {
    const top = pageIdx * PITCH;
    const bottom = top + PAGE_H;
    const next = activeStrokes().filter((s) => !s.points.some((p) => p.y >= top && p.y <= bottom));
    setStrokes(next);
    pushHistory(next);
    if (activeNoteId) {
      const images = activeNote?.images ?? [];
      updateNote(activeNoteId, { images: images.filter((image) => Math.floor(image.y / PITCH) !== pageIdx) });
    }
    showToast(`Cleared Page ${pageIdx + 1}`);
  };

  const handleDeletePage = (pageIdx: number) => {
    if (pageCount <= 1) return;
    const top = pageIdx * PITCH;
    const bottom = top + PAGE_H;
    const removedStrokes = cloneStrokes(
      activeStrokes().filter((stroke) => stroke.points.some((point) => point.y >= top && point.y <= bottom))
    );
    const removedImages = (activeNote?.images ?? [])
      .filter((image) => Math.floor(image.y / PITCH) === pageIdx)
      .map((image) => ({ ...image }));
    const removedBackground = activeNote?.pageBackgrounds?.[pageIdx];
    const next = cloneStrokes(
      activeStrokes().filter((s) => !s.points.some((p) => p.y >= top && p.y <= bottom))
    ).map((s) => ({
      ...s,
      points: s.points.map((p) => (p.y > bottom ? { ...p, y: p.y - PITCH } : p)),
    }));
    const nextPages = Math.max(1, pageCount - 1);
    setStrokes(next);
    pushHistory(next);
    setPageCount(nextPages);
    if (activeNoteId) {
      const images = (activeNote?.images ?? []).flatMap((image) => {
        const imagePage = Math.floor(image.y / PITCH);
        if (imagePage === pageIdx) return [];
        return [{ ...image, y: image.y > bottom ? image.y - PITCH : image.y }];
      });
      const pageBackgrounds = activeNote?.pageBackgrounds?.filter((_, index) => index !== pageIdx);
      updateNote(activeNoteId, { pageCount: nextPages, images, pageBackgrounds });
    }
    const nextCurrentPage = currentPageRef.current > pageIdx
      ? currentPageRef.current - 1
      : Math.min(currentPageRef.current, nextPages - 1);
    currentPageRef.current = nextCurrentPage;
    setCurrentPage(nextCurrentPage);
    setTimeout(() => jumpToPage(nextCurrentPage), 40);
    showToast(`Deleted Page ${pageIdx + 1}`, {
      label: 'Undo',
      onClick: () => {
        if (!activeNoteId) return;
        const latestNote = useAppStore.getState().notes.find((note) => note.id === activeNoteId);
        const restoredStrokes = [
          ...cloneStrokes(activeStrokes()).map((stroke) => ({
            ...stroke,
            points: stroke.points.map((point) => Math.floor(point.y / PITCH) >= pageIdx ? { ...point, y: point.y + PITCH } : point),
          })),
          ...removedStrokes,
        ];
        const restoredImages = [
          ...(latestNote?.images ?? []).map((image) => Math.floor(image.y / PITCH) >= pageIdx ? { ...image, y: image.y + PITCH } : { ...image }),
          ...removedImages,
        ];
        const restoredBackgrounds = latestNote?.pageBackgrounds?.slice() ?? (removedBackground !== undefined ? [] : undefined);
        if (restoredBackgrounds) restoredBackgrounds.splice(pageIdx, 0, removedBackground ?? '');
        const restoredPageCount = (latestNote?.pageCount ?? Math.max(1, pageCount)) + 1;
        setStrokes(restoredStrokes);
        pushHistory(restoredStrokes);
        setPageCount(restoredPageCount);
        updateNote(activeNoteId, {
          pageCount: restoredPageCount,
          images: restoredImages,
          pageBackgrounds: restoredBackgrounds,
        });
        const restoredCurrentPage = currentPageRef.current >= pageIdx ? currentPageRef.current + 1 : currentPageRef.current;
        currentPageRef.current = restoredCurrentPage;
        setCurrentPage(restoredCurrentPage);
        setTimeout(() => jumpToPage(restoredCurrentPage), 40);
        showToast(`Page ${pageIdx + 1} restored`);
      },
    });
  };

  const canUndo = !!toastAction || historyIndex > 0;
  const canRedo = historyIndex < historyLength - 1;

  return (
    <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".note,.pdf,image/*,.docx,.pptx,.xlsx,.txt,.rtf,.md,.html,.csv"
        style={{ display: 'none' }}
        onChange={handleImportFile}
      />
      {/* Main canvas area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, position: 'relative' }}>
        {/* Top-left: Back and image controls */}
        <div
          className="glass-panel no-drag"
          style={{
            position: 'absolute',
            top: 10,
            left: 12,
            zIndex: 65,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '4px 10px 4px 6px',
            borderRadius: 12,
            maxWidth: 'calc(50% - 20px)',
          }}
        >
          <button
            onClick={onBack}
            className="icon-btn"
            style={{ width: 30, height: 30 }}
            title="Back to notes"
          >
            <Icon name="arrow-left" size={16} />
          </button>

          {saveStatus === 'sync-error' ? (
            <button
              type="button"
              className="icon-btn"
              aria-label="Copy sync error details"
              title="Tap to copy sync details so you can share them for support"
              onClick={() => {
                const details = `BitPads cloud sync failed: ${syncError || 'No error details were returned.'}`;
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(details).then(
                    () => showToast('Sync details copied. Paste them into your support message.'),
                    () => window.alert(details),
                  );
                } else {
                  window.alert(details);
                }
              }}
              style={{ padding: '0 6px', minHeight: 30, fontSize: 10, fontWeight: 700, color: 'var(--coral)' }}
            >
              Sync issue · tap for details
            </button>
          ) : <span
            role="status"
            aria-live="polite"
            title={{
              saving: IS_IPAD ? 'Saving this note on this iPad…' : 'Saving this note locally…',
              local: IS_IPAD ? 'Saved on this iPad' : 'Saved locally on this device',
              syncing: 'Syncing your notes with your account…',
              synced: IS_IPAD ? 'Saved on this iPad and synced with your account' : 'Saved locally and synced with your account',
              offline: IS_IPAD ? 'Saved on this iPad. Cloud sync will resume when you are online.' : 'Saved locally. Cloud sync will resume when you are online.',
              'save-error': 'BitPads could not save this note on this device. Check available storage.',
              'sync-error': 'This note is saved locally, but account sync failed and will retry later.',
            }[saveStatus]}
            style={{
              maxWidth: 156,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              padding: '0 5px',
              fontSize: 10,
              fontWeight: 700,
              color: saveStatus === 'save-error' ? 'var(--coral)' : saveStatus === 'synced' ? 'var(--mint)' : 'var(--text-muted)',
            }}
          >
            {{ saving: 'Saving…', local: IS_IPAD ? 'Saved on iPad' : 'Saved locally', syncing: 'Syncing…', synced: 'Synced', offline: 'Saved offline', 'save-error': 'Save failed', 'sync-error': 'Sync issue' }[saveStatus]}
          </span>}
        </div>

        {/* Top-right: Undo · Redo · Share · More (⋯) · AI · Pages */}
        <div
          className="glass-panel no-drag"
          style={{
            position: 'absolute',
            top: 10,
            right: 12,
            zIndex: 65,
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 12,
          }}
        >
          {/* 1. Undo */}
          <button
            onClick={handleUndoClick}
            disabled={!canUndo}
            className="icon-btn"
            title={toastAction ? 'Undo page deletion (Ctrl+Z)' : `Undo (Ctrl+Z) · ${historyIndex}/${Math.max(0, historyLength - 1)}`}
            aria-label="Undo"
          >
            <Icon name="undo" size={16} />
          </button>

          {/* 2. Redo */}
          <button
            onClick={handleRedoClick}
            disabled={!canRedo}
            className="icon-btn"
            title={`Redo (Ctrl+Y) · ${historyIndex}/${Math.max(0, historyLength - 1)}`}
            aria-label="Redo"
          >
            <Icon name="redo" size={16} />
          </button>

          {/* 3. Share */}
          <button
            onClick={() => setOpenPopover((p) => (p === 'share' ? null : 'share'))}
            className={`icon-btn ${openPopover === 'share' ? 'active' : ''}`}
            title="Share & Export"
            aria-label="Share"
          >
            <Icon name="share" size={16} />
          </button>

          {/* 4. Three dots (More options & settings) */}
          <button
            onClick={() => setOpenPopover((p) => (p === 'more' ? null : 'more'))}
            className={`icon-btn ${openPopover === 'more' ? 'active' : ''}`}
            title="More options & settings"
            aria-label="More options"
          >
            <Icon name="more" size={16} />
          </button>

          {/* 5. AI feature */}
          <button
            onClick={() => {
              setOpenPopover(null);
              setShowPagesSidebar(false);
              setShowAiSidebar((open) => !open);
            }}
            className={`icon-btn ${showAiSidebar ? 'active' : ''}`}
            title="BitPads AI Study Companion"
            aria-label="AI"
            style={{
              color: showAiSidebar ? '#facc15' : '#d8b4fe',
            }}
          >
            <img src="./bitpad-mascot.svg" alt="" aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 6 }} />
          </button>

          {/* 6. Pages right sidebar toggle */}
          <button
            onClick={() => {
              setOpenPopover(null);
              setShowAiSidebar(false);
              togglePagesSidebar();
            }}
            className={`icon-btn ${showPagesSidebar ? 'active' : ''}`}
            title="Pages sidebar"
            aria-label="Pages"
          >
            <Icon name="pages" size={16} />
          </button>
        </div>

        {/* Popover windows below top-right buttons */}
        {openPopover === 'share' && (
          <SharePopover
            onExportPng={exportCurrentPng}
            onExportFullPng={exportFullPagesPng}
            onExportPdf={() => void exportPdf()}
            onExportNote={() => void exportNotability()}
            onExportJson={exportJson}
            onCopySummary={() => void copySummary()}
          />
        )}

        {openPopover === 'more' && activeNote && (
          <MoreOptionsPopover
            note={activeNote}
            folders={folders}
            paperStyle={paperStyle}
            paperTheme={paperTheme}
            scanlines={scanlines}
            penMode={penMode}
            onTogglePenMode={() => setPenMode(!penMode)}
            onPasteImage={() => void pasteImageFromClipboard()}
            onRename={(title) => updateNote(activeNote.id, { title })}
            onMoveFolder={(folderId) => moveNoteToFolder(activeNote.id, folderId)}
            onChangePaper={(style) => {
              updateNote(activeNote.id, { paperStyle: style });
              showToast(`Paper: ${style}`);
            }}
            onChangePaperTheme={(theme) => {
              setPaperTheme(theme);
              showToast(`Paper color: ${theme}`);
            }}
            onToggleScanlines={() => setScanlines(!scanlines)}
            onImportNoteFile={() => {
              const input = fileInputRef.current;
              if (!input) return;
              input.value = '';
              input.click();
            }}
            onExportNote={() => void exportNotability()}
            onClearAll={() => {
              if (window.confirm('Clear all strokes from this note?')) {
                clearStrokes();
                setOpenPopover(null);
                showToast('Note cleared');
              }
            }}
            onDeleteNote={() => {
              onDeleteNote(activeNote);
              setOpenPopover(null);
              onBack();
            }}
          />
        )}

        {/* Floating toolkit */}
        <FloatingToolkit />

        {/* Lasso selection floating actions */}
        {selectedStrokeIds.length > 0 && (
          <div
            className="glass-panel no-drag"
            style={{
              position: 'absolute',
              bottom: 58,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 65,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 10px',
              borderRadius: 12,
            }}
          >
            <span className="badge-pixel gold">{selectedStrokeIds.length} selected</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 4px' }}>
              {['#FFFFFF', '#FACC15', '#A855F7', '#34D399', '#38BDF8', '#FB7185'].map((c) => (
                <button
                  key={c}
                  onClick={() => recolorSelection(c)}
                  title={`Recolor selection ${c}`}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: c,
                    border: '1px solid rgba(255,255,255,0.35)',
                  }}
                />
              ))}
            </div>
            <button className="btn" style={{ minHeight: 36, padding: '6px 12px', fontSize: 12 }} onClick={duplicateSelection}>
              Duplicate
            </button>
            <button className="btn danger" style={{ minHeight: 36, padding: '6px 12px', fontSize: 12 }} onClick={deleteSelection}>
              Delete
            </button>
            <button
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              onClick={() => setSelectedStrokeIds([])}
              title="Deselect"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        )}

        {/* Scrollable page viewport */}
        <div
          ref={boxRef}
          onScroll={handleScroll}
          style={{
            flex: 1,
            position: 'relative',
            minHeight: 0,
            overflow: 'auto',
            background: '#0b101b',
            touchAction: 'none',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: spacerW,
              height: spacerH,
            }}
          >
            <canvas
              ref={canvasRef}
              className="no-drag"
              title="Paste a copied image here with Ctrl+V, or touch and hold to open paste options."
              onPointerDown={(event) => {
                if (event.pointerType === 'mouse') return;
                if (event.pointerType === 'touch' && isPinchingRef.current) return;
                if (!event.isPrimary) return;
                if (penMode && event.pointerType === 'touch') {
                  setOpenPopover(null);
                  const point = toPage(event.clientX, event.clientY);
                  if (tool !== 'hand' && imageAtPoint(point)) {
                    startStroke(event);
                    return;
                  }
                  drawingRef.current = true;
                  panRef.current = {
                    startX: event.clientX,
                    startY: event.clientY,
                    scrollLeft: boxRef.current?.scrollLeft ?? 0,
                    scrollTop: boxRef.current?.scrollTop ?? 0,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  return;
                }
                // Let iPadOS long-press callouts through on finger input so
                // users can invoke its native Paste action on the canvas.
                if (event.pointerType !== 'touch') event.preventDefault();
                startStroke(event);
              }}
              onPointerMove={(event) => { if (!isPinchingRef.current && event.pointerType !== 'mouse') moveStroke(event); }}
              onPointerUp={(event) => { if (!isPinchingRef.current && event.pointerType !== 'mouse') endStroke(); }}
              onPointerCancel={(event) => { if (!isPinchingRef.current && event.pointerType !== 'mouse') endStroke(); }}
              onMouseDown={(event) => {
                if (isPinchingRef.current) return;
                event.preventDefault();
                if (penMode) {
                  const point = toPage(event.clientX, event.clientY);
                  if (tool !== 'hand' && imageAtPoint(point)) {
                    startStroke(event);
                    return;
                  }
                  drawingRef.current = true;
                  panRef.current = {
                    startX: event.clientX,
                    startY: event.clientY,
                    scrollLeft: boxRef.current?.scrollLeft ?? 0,
                    scrollTop: boxRef.current?.scrollTop ?? 0,
                  };
                  return;
                }
                startStroke(event);
              }}
              style={{
                position: 'sticky',
                top: 0,
                left: 0,
                display: 'block',
                touchAction: 'none',
                WebkitTouchCallout: 'default',
                cursor:
                  tool === 'hand'
                    ? 'grab'
                    : tool === 'eraser'
                      ? 'cell'
                      : tool === 'text'
                        ? 'text'
                        : tool === 'lasso'
                          ? 'default'
                          : 'crosshair',
              }}
            />
            {textDraft && (() => {
              const { scale, offsetX, offsetY } = layout();
              const scrollLeft = boxRef.current?.scrollLeft ?? 0;
              const scrollTop = boxRef.current?.scrollTop ?? 0;
              return (
                <div
                  style={{
                    position: 'absolute',
                    left: scrollLeft + offsetX + textDraft.x * scale,
                    top: scrollTop + offsetY + textDraft.y * scale,
                    zIndex: 70,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <textarea
                    autoFocus
                    value={textDraft.text}
                    onChange={(e) => setTextDraft({ ...textDraft, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setTextDraft(null);
                      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') commitTextDraft();
                    }}
                    placeholder="Type note text…"
                    style={{
                      minWidth: 200,
                      minHeight: 54,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1.5px solid var(--accent)',
                      background: 'rgba(15, 21, 35, 0.94)',
                      color: textDraft.color,
                      fontSize: Math.max(14, Math.round(textDraft.fontSize * scale)),
                      fontFamily: 'var(--font-ui)',
                      fontWeight: 600,
                      lineHeight: 1.35,
                      outline: 'none',
                      resize: 'both',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn primary" style={{ minHeight: 34, padding: '4px 12px', fontSize: 12 }} onClick={commitTextDraft}>
                      Done
                    </button>
                    <button className="btn secondary" style={{ minHeight: 34, padding: '4px 10px', fontSize: 12 }} onClick={() => setTextDraft(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Bottom-left Canvas Zoom HUD */}
        <div className="glass-panel no-drag canvas-zoom-hud" style={{ bottom: 'calc(14px + var(--safe-area-inset-bottom))' }}>
          <button
            className="icon-btn"
            style={{ width: 34, height: 34 }}
            onClick={() => changeZoom(-0.15)}
            title="Zoom out"
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            className="icon-btn"
            style={{ minWidth: 50, height: 34, fontSize: 12, fontFamily: 'var(--font-mono)', fontWeight: 700 }}
            onClick={() => setZoom(1.25)}
            title="Reset canvas zoom to 125%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            className="icon-btn"
            style={{ width: 34, height: 34 }}
            onClick={() => changeZoom(0.15)}
            title="Zoom in"
            aria-label="Zoom in"
          >
            +
          </button>
        </div>

        {pageNotice !== null && (
          <div
            role="status"
            className="glass-panel"
            style={{
              position: 'absolute',
              bottom: 16,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 60,
              padding: '5px 10px',
              borderRadius: 9,
              color: 'var(--text)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              fontWeight: 700,
              pointerEvents: 'none',
              boxShadow: '0 8px 24px rgba(0, 0, 0, .4)',
            }}
          >
            Page {pageNotice + 1}/{pageCount}
          </div>
        )}

        {/* Toast feedback */}
        {toast && (
          <div
            className="popover-panel"
            style={{
              position: 'absolute',
              top: 58,
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '7px 14px',
              fontFamily: 'var(--font-pixel)',
              fontSize: 11,
              color: 'var(--pixel-yellow)',
              zIndex: 100,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              pointerEvents: toastAction ? 'auto' : 'none',
            }}
          >
            {toast}
            {toastAction && (
              <button
                className="btn secondary"
                style={{ minHeight: 44, padding: '7px 14px', fontSize: 12 }}
                onClick={() => {
                  const action = toastAction;
                  setToast(null);
                  setToastAction(null);
                  if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
                  toastTimerRef.current = null;
                  action.onClick();
                }}
              >
                {toastAction.label}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right sidebar: Pages */}
      {showPagesSidebar && (
        <PagesSidebar
          pageCount={pageCount}
          currentPage={currentPage}
          strokes={noteStrokes}
          paperStyle={paperStyle}
          onSelectPage={jumpToPage}
          onAddPage={handleAddPage}
          onDuplicatePage={handleDuplicatePage}
          onMovePage={handleMovePage}
          onClearPage={handleClearPage}
          onDeletePage={handleDeletePage}
          onClose={() => setShowPagesSidebar(false)}
        />
      )}
      {showAiSidebar && activeNote && (
        <AiSidebar
          note={activeNote}
          currentPage={currentPage}
          getCanvasDataUrl={() => canvasRef.current?.toDataURL('image/png') ?? null}
          onClose={() => setShowAiSidebar(false)}
          onOpenAccount={onOpenAccount}
        />
      )}
    </div>
  );
}
