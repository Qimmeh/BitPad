/* frontend/src/store/useAppStore.ts — global app state (Zustand).
 *
 * Single source of truth for notes, the active note, canvas strokes, and UI
 * state. The active note's strokes live inside notes[].strokes.
 */
import { create } from 'zustand';
import type { Note, Stroke } from '@/types';
import { newStrokeId } from '@/lib/strokes';
import { db } from '@/lib/db';

interface AppState {
  /* Notes */
  notes: Note[];
  activeNoteId: string | null;
  isLoading: boolean;

  /* Canvas UI */
  tool: 'pen' | 'highlighter' | 'eraser' | 'lasso';
  penColor: string;
  penWidth: number;
  isErasing: boolean;
  palette: string[];
  selectedStrokeIds: string[];

  /* Actions */
  setNotes: (notes: Note[]) => void;
  setActiveNote: (id: string | null) => void;
  addNote: (note: { title?: string }) => string;
  updateNote: (id: string, patch: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  setStrokes: (strokes: Stroke[]) => void;
  addStroke: (stroke: Stroke) => void;
  replaceStroke: (id: string, stroke: Stroke) => void;
  removeStroke: (id: string) => void;
  clearStrokes: () => void;
  setPen: (color: string, width: number) => void;
  setTool: (tool: 'pen' | 'highlighter' | 'eraser' | 'lasso') => void;
  setSelectedStrokeIds: (ids: string[]) => void;
  setErasing: (enabled: boolean) => void;
  setLoading: (loading: boolean) => void;
}

const DEFAULT_PALETTE: string[] = [
  '#D2B48C', '#FFDAB9', '#8B4513', '#2F4F4F', '#DA70D6', '#DEB887', '#5F9EA0',
  '#6699FF', '#FF69B4', '#ADFF2F', '#1E90FF', '#FFD700', '#FF4500', '#4682B4',
  '#2E8B57', '#FFB6C1',
];

export const useAppStore = create<AppState>((set, get) => ({
  notes: [],
  activeNoteId: null,
  isLoading: true,
  tool: 'pen',
  penColor: '#F0E6D2',
  penWidth: 2,
  isErasing: false,
  palette: DEFAULT_PALETTE,
  selectedStrokeIds: [],

  setNotes: (notes) => set({ notes }),

  setActiveNote: (id) => set({ activeNoteId: id }),

  addNote: (note: { title?: string }) => {
    const id = newStrokeId();
    const full: Note = {
      id,
      title: note.title ?? 'Untitled',
      strokes: [],
      updatedAt: Date.now(),
      createdAt: Date.now(),
    };
    set((state) => ({ notes: [full, ...state.notes], activeNoteId: id }));
    /* Persist to disk (local-first). Fire-and-forget — the in-memory note
     * is authoritative; a write failure must not block drawing. */
    void db.createNote({ id, title: note.title }).catch((err) =>
      console.error('[bitpad] failed to persist new note:', err)
    );
    return id;
  },

  updateNote: (id, patch) =>
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n,
      ),
    })),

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

  setStrokes: (strokes) => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes, updatedAt: Date.now() } : n,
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
          : n,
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
          : n,
      ),
    }));
  },

  removeStroke: (id) => {
    const noteId = get().activeNoteId;
    if (!noteId) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === noteId
          ? { ...n, strokes: n.strokes.filter((s: Stroke) => s.id !== id), updatedAt: Date.now() }
          : n,
      ),
    }));
  },

  clearStrokes: () => {
    const id = get().activeNoteId;
    if (!id) return;
    set((state) => ({
      notes: state.notes.map((n) =>
        n.id === id ? { ...n, strokes: [], updatedAt: Date.now() } : n,
      ),
    }));
  },

  setPen: (color, width) => set({ penColor: color, penWidth: width, isErasing: false }),

  setTool: (tool) =>
    set({
      tool,
      isErasing: tool === 'eraser',
      selectedStrokeIds: [], /* switching tools clears any lasso selection */
    }),

  setSelectedStrokeIds: (ids) => set({ selectedStrokeIds: ids }),

  setErasing: (enabled) => set({ isErasing: enabled }),

  setLoading: (loading) => set({ isLoading: loading }),
}));
