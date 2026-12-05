/* frontend/src/lib/db.ts — local-first storage layer (Electron IPC).
 *
 * Notes are persisted as JSON files in the Electron userData directory
 * (offline-first, Notability-style). The renderer never touches the
 * filesystem directly; every call goes through `window.api` → IPC → main.
 */
import type { Note } from '@/types';

export interface NoteRecord {
  id: string;
  title: string;
  updatedAt: number;
}

export interface DbApi {
  listNotes(): Promise<NoteRecord[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(note: { title?: string }): Promise<string>;
  saveNote(note: Note): Promise<void>;
  deleteNote(id: string): Promise<void>;
  syncFromCloud(notes: Note[]): Promise<void>;
}

export const db: DbApi = {
  listNotes: async () => (window as any).api?.listNotes?.() ?? [],
  getNote: async (id) => (window as any).api?.getNote?.(id) ?? null,
  createNote: async (note) => (window as any).api?.createNote?.(note) ?? '',
  saveNote: async (note) => (window as any).api?.saveNote?.(note) ?? Promise.resolve(),
  deleteNote: async (id) => (window as any).api?.deleteNote?.(id) ?? Promise.resolve(),
  syncFromCloud: async (_notes) => {},
};
