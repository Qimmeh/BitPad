/* frontend/src/lib/db.ts — local-first storage layer.
 *
 * Two interchangeable backends behind one interface:
 *   1. Electron  — window.api (preload bridge) → IPC → JSON files in userData
 *   2. Browser   — window.localStorage (web build / preview, same semantics)
 *
 * The renderer never touches the filesystem directly. If neither backend is
 * available every call degrades to a no-op so the UI still renders.
 */
import type { Folder, Note } from '@/types';

export interface NoteRecord {
  id: string;
  title: string;
  updatedAt: number;
  folderId: string | null;
}

export interface FolderRecord {
  id: string;
  title: string;
  color: string;
  createdAt: number;
  updatedAt: number;
}

export interface DbApi {
  readonly backend: 'electron' | 'localStorage' | 'none';
  readonly apiConnected: boolean;

  /* Folders */
  listFolders(): Promise<FolderRecord[]>;
  createFolder(folder: { id?: string; title?: string; color?: string }): Promise<string>;
  saveFolder(folder: Folder): Promise<void>;
  deleteFolder(id: string): Promise<void>;

  /* Notes */
  listNotes(): Promise<NoteRecord[]>;
  getNote(id: string): Promise<Note | null>;
  createNote(note: { id?: string; title?: string; folderId?: string | null }): Promise<string>;
  saveNote(note: Note): Promise<void>;
  deleteNote(id: string): Promise<void>;
}

const NOTE_PREFIX = 'bitpad.note.';
const FOLDER_PREFIX = 'bitpad.folder.';
const DEFAULT_FOLDER_COLOR = '#FFD700';

function bridge(): any {
  return typeof window === 'undefined' ? undefined : (window as any).api;
}

function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ------------------------------------------------------------------ */
/* Browser backend (localStorage) — mirrors the Electron IPC handlers. */
/* ------------------------------------------------------------------ */

function lsKeys(prefix: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(prefix)) out.push(k);
  }
  return out;
}

function lsRead<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function lsWrite(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error('[bitpad] localStorage write failed:', err);
  }
}

const localBackend: Omit<DbApi, 'backend' | 'apiConnected'> = {
  listFolders: async () => {
    const rows: FolderRecord[] = [];
    for (const key of lsKeys(FOLDER_PREFIX)) {
      const f = lsRead<Folder>(key);
      if (!f?.id) continue;
      rows.push({
        id: f.id,
        title: f.title || 'Untitled Folder',
        color: f.color || DEFAULT_FOLDER_COLOR,
        createdAt: f.createdAt ?? Date.now(),
        updatedAt: f.updatedAt ?? f.createdAt ?? Date.now(),
      });
    }
    return rows.sort((a, b) => b.createdAt - a.createdAt);
  },

  createFolder: async (folder) => {
    const id = folder.id || uid();
    const now = Date.now();
    lsWrite(`${FOLDER_PREFIX}${id}`, {
      id,
      title: folder.title || 'Untitled Folder',
      color: folder.color || DEFAULT_FOLDER_COLOR,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  },

  saveFolder: async (folder) => {
    lsWrite(`${FOLDER_PREFIX}${folder.id}`, { ...folder, updatedAt: Date.now() });
  },

  deleteFolder: async (id) => {
    window.localStorage.removeItem(`${FOLDER_PREFIX}${id}`);
  },

  listNotes: async () => {
    const rows: NoteRecord[] = [];
    for (const key of lsKeys(NOTE_PREFIX)) {
      const n = lsRead<Note>(key);
      if (!n?.id) continue;
      rows.push({
        id: n.id,
        title: n.title || 'Untitled',
        updatedAt: n.updatedAt ?? n.createdAt ?? Date.now(),
        folderId: n.folderId ?? null,
      });
    }
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  },

  getNote: async (id) => lsRead<Note>(`${NOTE_PREFIX}${id}`),

  createNote: async (note) => {
    const id = note.id || uid();
    const now = Date.now();
    lsWrite(`${NOTE_PREFIX}${id}`, {
      id,
      title: note.title || 'Untitled',
      strokes: [],
      folderId: note.folderId ?? null,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  },

  saveNote: async (note) => {
    lsWrite(`${NOTE_PREFIX}${note.id}`, { ...note, updatedAt: note.updatedAt ?? Date.now() });
  },

  deleteNote: async (id) => {
    window.localStorage.removeItem(`${NOTE_PREFIX}${id}`);
  },
};

/* ------------------------------------------------------------------ */
/* Electron backend (IPC)                                              */
/* ------------------------------------------------------------------ */

function electronBackend(a: any): Omit<DbApi, 'backend' | 'apiConnected'> {
  return {
    listFolders: () => a.listFolders(),
    createFolder: (folder) => a.createFolder(folder),
    saveFolder: (folder) => a.saveFolder(folder),
    deleteFolder: (id) => a.deleteFolder(id),
    listNotes: () => a.listNotes(),
    getNote: (id) => a.getNote(id),
    createNote: (note) => a.createNote(note),
    saveNote: (note) => a.saveNote(note),
    deleteNote: (id) => a.deleteNote(id),
  };
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

const bridgeApi = bridge();

export const db: DbApi = {
  backend: bridgeApi
    ? 'electron'
    : typeof window !== 'undefined' && 'localStorage' in window
      ? 'localStorage'
      : 'none',
  apiConnected: !!bridgeApi,
  ...(bridgeApi ? electronBackend(bridgeApi) : localBackend),
};

if (db.backend === 'localStorage') {
  console.info('[bitpad] Electron bridge not found — using localStorage backend (web preview mode).');
}
