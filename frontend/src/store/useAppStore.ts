/* frontend/src/store/useAppStore.ts — global app state (Zustand).
 *
 * Single source of truth for notes, folders, the active note/folder,
 * canvas strokes, and UI state. Local-first: in-memory is authoritative,
 * disk writes are fire-and-forget via Electron IPC.
 */
import { create } from 'zustand';
import type { Folder, Note, Stroke } from '@/types';
import { newStrokeId } from '@/lib/strokes';
import { db } from '@/lib/db';

interface AppState {
  /* Notes */
  notes: Note[];
  folders: Folder[];
  activeNoteId: string | null;
  activeFolderId: string | null;
  isLoading: boolean;

  /* Canvas UI */
  tool: 'pen' | 'highlighter' | 'eraser' | 'lasso' | 'hand';
  penColor: string;
  penWidth: number;
  isErasing: boolean;
  palette: string[];
  selectedStrokeIds: string[];

  /* Zoom — local canvas zoom, persisted per-app (not per-note). */
  zoom: number;
  setZoom: (z: number) => void;

  /* Actions */
  setNotes: (notes: Note[]) => void;
  setFolders: (folders: Folder[]) => void;
  setActiveNote: (id: string | null) => void;
  setActiveFolder: (id: string | null) => void;
  addFolder: (folder: { title?: string }) => string;
  addNote: (note: { title?: string; folderId?: string | null }) => string;
  updateNote: (id: string, patch: Partial<Note>) => void;
  updateFolder: (id: string, patch: Partial<Folder>) => void;
  moveNoteToFolder: (noteId: string, folderId: string | null) => void;
  deleteNote: (id: string) => void;
  deleteFolder: (id: string) => void;
  setStrokes: (strokes: Stroke[]) => void;
  addStroke: (stroke: Stroke) => void;
  replaceStroke: (id: string, stroke: Stroke) => void;
  removeStroke: (id: string) => void;
  clearStrokes: () => void;

  /* History (undo/redo) — snapshots of the active note's strokes.
   * Pushed on stroke completion / erase / clear / remove, not mid-draw,
   * so one undo = one whole stroke, not one pointer sample. */
  history: Stroke[][];
  historyIndex: number;
  maxHistory: number;
  pushHistory: (strokes: Stroke[]) => void;
  undo: () => void;
  redo: () => void;

  setPen: (color: string, width: number) => void;
  setTool: (tool: 'pen' | 'highlighter' | 'eraser' | 'lasso' | 'hand') => void;
  setSelectedStrokeIds: (ids: string[]) => void;
  setErasing: (enabled: boolean) => void;
  setLoading: (loading: boolean) => void;

  /* Stroke style — applies to new pen/highlighter strokes. */
  strokeStyle: 'uniform' | 'pressure' | 'dashed' | 'dotted';
  setStrokeStyle: (style: 'uniform' | 'pressure' | 'dashed' | 'dotted') => void;
}

const DEFAULT_PALETTE: string[] = [
  '#D2B48C', '#FFDAB9', '#8B4513', '#2F4F4F', '#DA70D6', '#DEB887', '#5F9EA0',
  '#6699FF', '#FF69B4', '#ADFF2F', '#1E90FF', '#FFD700', '#FF4500', '#4682B4',
  '#2E8B57', '#FFB6C1',
];

export const useAppStore = create<AppState>((set, get) => ({
  notes: [],
  folders: [],
  activeNoteId: null,
  activeFolderId: null,
  isLoading: true,
  tool: 'pen',
  penColor: '#111827',
  penWidth: 8,
  isErasing: false,
  palette: DEFAULT_PALETTE,
  selectedStrokeIds: [],

  /* Zoom */
  zoom: 1,

  /* Stroke style */
  strokeStyle: 'uniform',

  /* History (undo/redo) */
  maxHistory: 50,
  history: [[]],
  historyIndex: 0,

  setNotes: (notes) => set({ notes }),

  setFolders: (folders) => set({ folders }),

  setActiveNote: (id) => set({ activeNoteId: id }),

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

  addNote: (note: { title?: string; folderId?: string | null }) => {
    const id = newStrokeId();
    const full: Note = {
      id,
      title: note.title ?? 'Untitled',
      strokes: [],
      updatedAt: Date.now(),
      createdAt: Date.now(),
      folderId: note.folderId ?? null,
    };
    set((state) => ({
      notes: [full, ...state.notes],
      activeNoteId: id,
      activeFolderId: note.folderId ?? null,
      history: [[]],
      historyIndex: 0,
    }));
    /* Persist to disk (local-first). Fire-and-forget. */
    void db.createNote({ id, title: note.title, folderId: full.folderId }).catch(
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
    set((state) => {
      const notes = state.notes.filter((n) => n.id !== id);
      return {
        notes,
        activeNoteId: state.activeNoteId === id ? (notes[0]?.id ?? null) : state.activeNoteId,
      };
    });
    void db.deleteNote(id).catch((err) =>
      console.error('[bitpad] failed to delete note from disk:', err)
    );
  },

  deleteFolder: (id) => {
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
    void get().pushHistory(strokes);
  },

  clearStrokes: () => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes: [], updatedAt: Date.now() } : n
      ),
    }));
    void get().pushHistory([]);
  },

  pushHistory: (strokes) => {
    set((state) => {
      const next = state.history.slice(0, state.historyIndex + 1);
      next.push(strokes);
      if (next.length > state.maxHistory) next.shift();
      return {
        history: next,
        historyIndex: next.length - 1,
      };
    });
  },

  undo: () => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => {
      if (state.historyIndex <= 0) return state;
      const nextIndex = state.historyIndex - 1;
      return {
        historyIndex: nextIndex,
        notes: state.notes.map((n) =>
          n.id === id
            ? { ...n, strokes: state.history[nextIndex], updatedAt: Date.now() }
            : n
        ),
      };
    });
  },

  redo: () => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => {
      if (state.historyIndex >= state.history.length - 1) return state;
      const nextIndex = state.historyIndex + 1;
      return {
        historyIndex: nextIndex,
        notes: state.notes.map((n) =>
          n.id === id
            ? { ...n, strokes: state.history[nextIndex], updatedAt: Date.now() }
            : n
        ),
      };
    });
  },

  setPen: (color, width) => set({ penColor: color, penWidth: width, isErasing: false }),

  setStrokeStyle: (style) => set({ strokeStyle: style }),

  setTool: (tool) =>
    set({
      tool,
      isErasing: tool === 'eraser',
      selectedStrokeIds: [], /* switching tools clears any lasso selection */
    }),

  setSelectedStrokeIds: (ids) => set({ selectedStrokeIds: ids }),

  setErasing: (enabled) => set({ isErasing: enabled }),

  setZoom: (z) => set({ zoom: Math.max(0.25, Math.min(4, z)) }),

  setLoading: (loading) => set({ isLoading: loading }),

  /* Wipe every note + folder from memory and persistence. Useful to start
   * from a clean slate. Fire-and-forget for the persistence layer. */
  clearAllData: () => {
    (async () => {
      try {
        const notes = await db.listNotes();
        for (const n of notes) await db.deleteNote(n.id);
        const folders = await db.listFolders();
        for (const f of folders) await db.deleteFolder(f.id);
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
    });
  },
  }));
