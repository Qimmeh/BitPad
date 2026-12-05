/* frontend/src/lib/db.ts — local-first storage layer (Electron IPC).
 *
 * Notes are persisted as JSON files in the Electron userData directory
 * (offline-first, Notability-style). The renderer never touches the
 * filesystem directly; every call goes through `window.api` → IPC → main.
 *
 * If `window.api` is not exposed (preload not loaded), all methods degrade
 * gracefully and `apiConnected` stays false so the UI can show a clear
 * message instead of a blank screen.
 */
import type { Note } from '@/types';

export interface NoteRecord {
  id: string;
  title: string;
  updatedAt: number;
}

export interface DbApi {
  apiConnected: boolean;
  listNotes(): Promise<NoteRecord[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(note: { id?: string; title?: string }): Promise<string>;
  saveNote(note: Note): Promise<void>;
  deleteNote(id: string): Promise<void>;
  syncFromCloud(notes: Note[]): Promise<void>;
}

function api() {
  return (window as any).api;
}

export const db: DbApi = {
  apiConnected: false,

  listNotes: async () => {
    if (!api()) return [];
    return api().listNotes();
  },

  getNote: async (id) => {
    if (!api()) return null;
    return api().getNote(id);
  },

  createNote: async (note: { id?: string; title?: string }) => {
    if (!api()) return '';
    return api().createNote(note);
  },

  saveNote: async (note) => {
    if (!api()) return Promise.resolve();
    return api().saveNote(note);
  },

  deleteNote: async (id) => {
    if (!api()) return Promise.resolve();
    return api().deleteNote(id);
  },

  syncFromCloud: async (_notes) => {},
};

/* Detect whether the preload bridge is available. */
export function checkApiConnection() {
  db.apiConnected = !!api();
  console.log('[bitpad] apiConnected:', db.apiConnected);
  if (!db.apiConnected) {
    console.warn(
      '[bitpad] window.api not exposed — Electron preload may not be loaded. ' +
        'Check that preload.js exists at dist/backend/preload.js and webPreferences.preload points to it.'
    );
  }
}
