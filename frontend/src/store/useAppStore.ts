/* frontend/src/store/useAppStore.ts — global app state (Zustand).
 *
 * Single source of truth for notes, folders, the active note/folder,
 * canvas strokes, undo/redo history, and UI preferences.
 * Local-first: in-memory is authoritative, disk writes are fire-and-forget.
 */
import { create } from 'zustand';
import type { Folder, Note, PaperStyle, PaperTheme, ShapeKind, Stroke, ToolId } from '@/types';
import { cloneStrokes, newStrokeId } from '@/lib/strokes';
import { db } from '@/lib/db';
import { rememberDeletedFolder, rememberDeletedNote, rememberRestoredNote } from '@/lib/supabase';

const SCANLINES_KEY = 'bitpad.scanlines';
const PEN_MODE_KEY = 'bitpad.penMode';
const PAPER_KEY = 'bitpad.defaultPaper';
const PAPER_THEME_KEY = 'bitpad.paperTheme';

function loadPaperThemePref(): PaperTheme {
  try {
    const v = window.localStorage.getItem(PAPER_THEME_KEY);
    if (v === 'dark' || v === 'warm' || v === 'light') return v;
  } catch {
    /* ignore */
  }
  return 'dark';
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === 'true';
  } catch {
    return fallback;
  }
}

function loadPaperPref(): PaperStyle {
  try {
    const v = window.localStorage.getItem(PAPER_KEY);
    if (v === 'blank' || v === 'dots' || v === 'ruled' || v === 'grid') return v;
  } catch {
    /* ignore */
  }
  return 'dots';
}

function strokesEqual(a: Stroke[], b: Stroke[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const sa = a[i];
    const sb = b[i];
    if (
      sa.id !== sb.id ||
      sa.color !== sb.color ||
      sa.width !== sb.width ||
      sa.style !== sb.style ||
      sa.points.length !== sb.points.length
    ) {
      return false;
    }
    for (let j = 0; j < sa.points.length; j++) {
      if (sa.points[j].x !== sb.points[j].x || sa.points[j].y !== sb.points[j].y) {
        return false;
      }
    }
  }
  return true;
}

interface AppState {
  /* Notes */
  notes: Note[];
  folders: Folder[];
  activeNoteId: string | null;
  activeFolderId: string | null;
  isLoading: boolean;

  /* Canvas UI */
  tool: ToolId;
  toolCustomizations: Partial<Record<ToolId, { color: string; width: number; style: 'uniform' | 'pressure' | 'dashed' | 'dotted' }>>;
  shapeKind: ShapeKind;
  penColor: string;
  penWidth: number;
  isErasing: boolean;
  palette: string[];
  selectedStrokeIds: string[];

  /* Right sidebar (Pages) & Preferences */
  showPagesSidebar: boolean;
  setShowPagesSidebar: (open: boolean) => void;
  togglePagesSidebar: () => void;
  scanlines: boolean;
  setScanlines: (enabled: boolean) => void;
  penMode: boolean;
  setPenMode: (enabled: boolean) => void;
  defaultPaperStyle: PaperStyle;
  setDefaultPaperStyle: (style: PaperStyle) => void;
  paperTheme: PaperTheme;
  setPaperTheme: (theme: PaperTheme) => void;

  /* Zoom — local canvas zoom */
  zoom: number;
  setZoom: (z: number) => void;

  /* Actions */
  setNotes: (notes: Note[]) => void;
  setFolders: (folders: Folder[]) => void;
  setActiveNote: (id: string | null) => void;
  setActiveFolder: (id: string | null) => void;
  addFolder: (folder: { title?: string }) => string;
  addNote: (note: { title?: string; folderId?: string | null; paperStyle?: PaperStyle }) => string;
  updateNote: (id: string, patch: Partial<Note>) => void;
  saveNoteViewport: (id: string, viewport: NonNullable<Note['viewport']>) => void;
  updateFolder: (id: string, patch: Partial<Folder>) => void;
  moveNoteToFolder: (noteId: string, folderId: string | null) => void;
  deleteNote: (id: string) => void;
  restoreNote: (note: Note) => void;
  deleteFolder: (id: string) => void;
  setStrokes: (strokes: Stroke[]) => void;
  addStroke: (stroke: Stroke) => void;
  replaceStroke: (id: string, stroke: Stroke) => void;
  removeStroke: (id: string) => void;
  clearStrokes: () => void;

  /* History (undo/redo) — snapshots of the active note's strokes. */
  history: Stroke[][];
  historyIndex: number;
  maxHistory: number;
  initHistory: (strokes: Stroke[]) => void;
  pushHistory: (strokes: Stroke[]) => void;
  undo: () => boolean;
  redo: () => boolean;

  setPen: (color: string, width: number) => void;
  setTool: (tool: ToolId) => void;
  setShapeKind: (kind: ShapeKind) => void;
  setSelectedStrokeIds: (ids: string[]) => void;
  setErasing: (enabled: boolean) => void;
  setLoading: (loading: boolean) => void;
  clearAllData: () => void;

  /* Stroke style — applies to new pen/pencil/highlighter strokes. */
  strokeStyle: 'uniform' | 'pressure' | 'dashed' | 'dotted';
  setStrokeStyle: (style: 'uniform' | 'pressure' | 'dashed' | 'dotted') => void;
}

const DEFAULT_PALETTE: string[] = [
  '#FFFFFF', '#FACC15', '#A855F7', '#34D399', '#38BDF8', '#FB7185', '#FB923C', '#94A3B8',
  '#D2B48C', '#FFDAB9', '#6699FF', '#FF69B4', '#ADFF2F', '#1E90FF', '#FF4500', '#2E8B57',
];

export const useAppStore = create<AppState>((set, get) => ({
  notes: [],
  folders: [],
  activeNoteId: null,
  activeFolderId: null,
  isLoading: true,
  tool: 'pen',
  toolCustomizations: {
    pen: { color: '#FFFFFF', width: 6, style: 'uniform' },
    pencil: { color: '#FFFFFF', width: 3, style: 'uniform' },
    highlighter: { color: '#FACC15', width: 8, style: 'uniform' },
    eraser: { color: '#FFFFFF', width: 18, style: 'uniform' },
    shapes: { color: '#FFFFFF', width: 4, style: 'uniform' },
  },
  shapeKind: 'rect',
  penColor: '#FFFFFF',
  penWidth: 6,
  isErasing: false,
  palette: DEFAULT_PALETTE,
  selectedStrokeIds: [],

  showPagesSidebar: false,
  setShowPagesSidebar: (open) => set({ showPagesSidebar: open }),
  togglePagesSidebar: () => set((s) => ({ showPagesSidebar: !s.showPagesSidebar })),

  scanlines: loadBoolPref(SCANLINES_KEY, false),
  setScanlines: (enabled) => {
    try {
      window.localStorage.setItem(SCANLINES_KEY, String(enabled));
    } catch {
      /* ignore */
    }
    set({ scanlines: enabled });
  },

  penMode: loadBoolPref(PEN_MODE_KEY, false),
  setPenMode: (enabled) => {
    try {
      window.localStorage.setItem(PEN_MODE_KEY, String(enabled));
    } catch {
      /* ignore */
    }
    set({ penMode: enabled });
  },

  defaultPaperStyle: loadPaperPref(),
  setDefaultPaperStyle: (style) => {
    try {
      window.localStorage.setItem(PAPER_KEY, style);
    } catch {
      /* ignore */
    }
    set({ defaultPaperStyle: style });
  },

  paperTheme: loadPaperThemePref(),
  setPaperTheme: (paperTheme) => {
    try {
      window.localStorage.setItem(PAPER_THEME_KEY, paperTheme);
    } catch {
      /* ignore */
    }
    set({ paperTheme });
  },

  /* Zoom */
  zoom: 1.25,

  /* Stroke style */
  strokeStyle: 'uniform',

  /* History (undo/redo) */
  maxHistory: 50,
  history: [[]],
  historyIndex: 0,

  setNotes: (notes) => set({ notes }),

  setFolders: (folders) => set({ folders }),

  setActiveNote: (id) => set({ activeNoteId: id, selectedStrokeIds: [] }),

  setActiveFolder: (id) => set({ activeFolderId: id }),

  addFolder: (folder: { title?: string }) => {
    const id = newStrokeId();
    const full: Folder = {
      id,
      title: folder.title ?? 'Untitled Folder',
      color: DEFAULT_PALETTE[get().folders.length % DEFAULT_PALETTE.length],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    set((state) => ({ folders: [full, ...state.folders], activeFolderId: id }));
    void db
      .createFolder({ id, title: full.title, color: full.color })
      .catch((err) => console.error('[bitpad] failed to persist new folder:', err));
    return id;
  },

  addNote: (note: { title?: string; folderId?: string | null; paperStyle?: PaperStyle }) => {
    const id = newStrokeId();
    const full: Note = {
      id,
      title: note.title ?? 'Untitled Note',
      strokes: [],
      updatedAt: Date.now(),
      createdAt: Date.now(),
      folderId: note.folderId ?? null,
      paperStyle: note.paperStyle ?? get().defaultPaperStyle,
      pageCount: 1,
    };
    set((state) => ({
      notes: [full, ...state.notes],
      activeNoteId: id,
      activeFolderId: note.folderId ?? null,
      history: [[]],
      historyIndex: 0,
      selectedStrokeIds: [],
    }));
    /* Persist to disk (local-first). Fire-and-forget. */
    void db.createNote({ id, title: full.title, folderId: full.folderId }).catch(
      (err) => console.error('[bitpad] failed to persist new note:', err)
    );
    return id;
  },

  updateNote: (id, patch) => {
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n
      ),
    }));
    const updated = get().notes.find((n) => n.id === id);
    if (updated) {
      void db.saveNote(updated).catch((err) =>
        console.error('[bitpad] failed to persist note update:', err)
      );
    }
  },

  saveNoteViewport: (id, viewport) => {
    set((state) => ({
      notes: state.notes.map((note) => note.id === id ? { ...note, viewport } : note),
    }));
    const updated = get().notes.find((note) => note.id === id);
    if (updated) {
      void db.saveNote(updated).catch((err) => console.error('[bitpad] failed to save note position:', err));
    }
  },

  updateFolder: (id, patch) => {
    set((state) => ({
      folders: state.folders.map((f) =>
        f.id === id ? { ...f, ...patch, updatedAt: Date.now() } : f
      ),
    }));
    const updated = get().folders.find((f) => f.id === id);
    if (updated) {
      void db.saveFolder(updated).catch((err) =>
        console.error('[bitpad] failed to persist folder update:', err)
      );
    }
  },

  moveNoteToFolder: (noteId, folderId) => {
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === noteId ? { ...n, folderId, updatedAt: Date.now() } : n
      ),
    }));
    const updated = get().notes.find((n) => n.id === noteId);
    if (updated) {
      void db.saveNote(updated).catch((err) =>
        console.error('[bitpad] failed to move note:', err)
      );
    }
  },

  deleteNote: (id) => {
    rememberDeletedNote(id);
    set((state) => {
      const notes = state.notes.filter((n) => n.id !== id);
      return {
        notes,
        activeNoteId: state.activeNoteId === id ? null : state.activeNoteId,
        selectedStrokeIds: [],
      };
    });
    void db.deleteNote(id).catch((err) =>
      console.error('[bitpad] failed to delete note from disk:', err)
    );
  },

  restoreNote: (note) => {
    rememberRestoredNote(note.id);
    const restored = { ...note, updatedAt: Date.now() };
    set((state) => ({ notes: [restored, ...state.notes.filter((item) => item.id !== note.id)] }));
    void db.saveNote(restored).catch((err) =>
      console.error('[bitpad] failed to restore deleted note:', err)
    );
  },

  deleteFolder: (id) => {
    rememberDeletedFolder(id);
    const unfiled: Note[] = [];
    set((state) => {
      const folders = state.folders.filter((f) => f.id !== id);
      /* Notes are never deleted with their folder — they become unfiled. */
      const notes = state.notes.map((n) => {
        if (n.folderId !== id) return n;
        const next = { ...n, folderId: null, updatedAt: Date.now() };
        unfiled.push(next);
        return next;
      });
      return {
        folders,
        notes,
        activeFolderId: state.activeFolderId === id ? null : state.activeFolderId,
        activeNoteId:
          state.activeNoteId && notes.find((n) => n.id === state.activeNoteId)
            ? state.activeNoteId
            : notes[0]?.id ?? null,
      };
    });
    for (const n of unfiled) {
      void db.saveNote(n).catch((err) =>
        console.error('[bitpad] failed to unfile note:', err)
      );
    }
    void db.deleteFolder(id).catch((err) =>
      console.error('[bitpad] failed to delete folder from disk:', err)
    );
  },

  setStrokes: (strokes) => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes, updatedAt: Date.now() } : n
      ),
    }));
  },

  addStroke: (stroke) => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id
          ? { ...n, strokes: [...n.strokes, stroke], updatedAt: Date.now() }
          : n
      ),
    }));
  },

  replaceStroke: (id, stroke) => {
    const noteId = get().activeNoteId;
    if (!noteId) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === noteId
          ? {
              ...n,
              strokes: n.strokes.map((s: Stroke) => (s.id === id ? stroke : s)),
              updatedAt: Date.now(),
            }
          : n
      ),
    }));
  },

  removeStroke: (id) => {
    const noteId = get().activeNoteId;
    if (!noteId) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === noteId
          ? {
              ...n,
              strokes: n.strokes.filter((s: Stroke) => s.id !== id),
              updatedAt: Date.now(),
            }
          : n
      ),
    }));
    const strokes = get().notes.find((n) => n.id === noteId)?.strokes ?? [];
    get().pushHistory(strokes);
  },

  clearStrokes: () => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes: [], updatedAt: Date.now() } : n
      ),
      selectedStrokeIds: [],
    }));
    get().pushHistory([]);
  },

  initHistory: (strokes) => {
    const snapshot = cloneStrokes(strokes);
    console.log('[History] initHistory:', {
      activeNoteId: get().activeNoteId,
      strokeCount: snapshot.length,
    });
    set({
      history: [snapshot],
      historyIndex: 0,
      selectedStrokeIds: [],
    });
  },

  pushHistory: (strokes) => {
    const snapshot = cloneStrokes(strokes);
    const { history, historyIndex, maxHistory, activeNoteId } = get();
    const current = history[historyIndex] ?? [];
    if (strokesEqual(current, snapshot)) {
      console.log('[History] pushHistory skipped (snapshot unchanged)', {
        activeNoteId,
        historyIndex,
        historyLength: history.length,
        strokeCount: snapshot.length,
      });
      return;
    }
    const next = history.slice(0, historyIndex + 1);
    next.push(snapshot);
    if (next.length > maxHistory) next.shift();
    const nextIndex = next.length - 1;
    console.log('[History] pushHistory committed:', {
      activeNoteId,
      prevIndex: historyIndex,
      newIndex: nextIndex,
      historyLength: next.length,
      strokeCount: snapshot.length,
    });
    set({
      history: next,
      historyIndex: nextIndex,
    });
  },

  undo: () => {
    const state = get();
    const id = state.activeNoteId;
    if (!id) {
      console.warn('[Undo] failed: no activeNoteId');
      return false;
    }
    const currentNote = state.notes.find((n) => n.id === id);
    const beforeCount = currentNote?.strokes.length ?? 0;
    console.log('[Undo] invoked:', {
      activeNoteId: id,
      historyIndex: state.historyIndex,
      historyLength: state.history.length,
      strokesBefore: beforeCount,
    });
    if (state.historyIndex <= 0) {
      console.log('[Undo] blocked: already at oldest history snapshot (historyIndex=0)');
      return false;
    }
    const nextIndex = state.historyIndex - 1;
    const restored = cloneStrokes(state.history[nextIndex] ?? []);
    set({
      historyIndex: nextIndex,
      selectedStrokeIds: [],
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes: restored, updatedAt: Date.now() } : n
      ),
    });
    console.log('[Undo] success:', {
      activeNoteId: id,
      historyIndex: `${state.historyIndex} -> ${nextIndex}`,
      historyLength: state.history.length,
      strokes: `${beforeCount} -> ${restored.length}`,
    });
    return true;
  },

  redo: () => {
    const state = get();
    const id = state.activeNoteId;
    if (!id) {
      console.warn('[Redo] failed: no activeNoteId');
      return false;
    }
    const currentNote = state.notes.find((n) => n.id === id);
    const beforeCount = currentNote?.strokes.length ?? 0;
    console.log('[Redo] invoked:', {
      activeNoteId: id,
      historyIndex: state.historyIndex,
      historyLength: state.history.length,
      strokesBefore: beforeCount,
    });
    if (state.historyIndex >= state.history.length - 1) {
      console.log('[Redo] blocked: already at newest history snapshot');
      return false;
    }
    const nextIndex = state.historyIndex + 1;
    const restored = cloneStrokes(state.history[nextIndex] ?? []);
    set({
      historyIndex: nextIndex,
      selectedStrokeIds: [],
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes: restored, updatedAt: Date.now() } : n
      ),
    });
    console.log('[Redo] success:', {
      activeNoteId: id,
      historyIndex: `${state.historyIndex} -> ${nextIndex}`,
      historyLength: state.history.length,
      strokes: `${beforeCount} -> ${restored.length}`,
    });
    return true;
  },

  setPen: (color, width) => set((state) => ({
    penColor: color,
    penWidth: width,
    isErasing: false,
    toolCustomizations: { ...state.toolCustomizations, [state.tool]: { color, width, style: state.strokeStyle } },
  })),

  setStrokeStyle: (style) => set((state) => ({
    strokeStyle: style,
    toolCustomizations: { ...state.toolCustomizations, [state.tool]: { color: state.penColor, width: state.penWidth, style } },
  })),

  setTool: (tool) => set((state) => {
    const saved = { color: state.penColor, width: state.penWidth, style: state.strokeStyle };
    const toolCustomizations = { ...state.toolCustomizations, [state.tool]: saved };
    const next = toolCustomizations[tool];
    return {
      tool,
      toolCustomizations,
      ...(next ? { penColor: next.color, penWidth: next.width, strokeStyle: next.style } : {}),
      isErasing: tool === 'eraser',
      selectedStrokeIds: [],
    };
  }),

  setShapeKind: (shapeKind) => set({ shapeKind }),

  setSelectedStrokeIds: (ids) => set({ selectedStrokeIds: ids }),

  setErasing: (enabled) => set({ isErasing: enabled }),

  setZoom: (z) => set({ zoom: Math.max(0.25, Math.min(4, Number(z.toFixed(3)))) }),

  setLoading: (loading) => set({ isLoading: loading }),

  /* Wipe every note + folder from memory and persistence. */
  clearAllData: () => {
    const current = get();
    for (const note of current.notes) rememberDeletedNote(note.id);
    for (const folder of current.folders) rememberDeletedFolder(folder.id);
    (async () => {
      try {
        const [notes, folders] = await Promise.all([db.listNotes(), db.listFolders()]);
        for (const note of notes) {
          rememberDeletedNote(note.id);
          await db.deleteNote(note.id);
        }
        for (const folder of folders) {
          rememberDeletedFolder(folder.id);
          await db.deleteFolder(folder.id);
        }
      } catch (err) {
        console.error('[bitpad] clearAllData persistence failed:', err);
      }
    })();
    set({
      notes: [],
      folders: [],
      activeNoteId: null,
      activeFolderId: null,
      history: [[]],
      historyIndex: 0,
      selectedStrokeIds: [],
    });
  },
}));
