/* frontend/src/lib/db.ts — local-first storage layer.
 *
 * Two interchangeable backends behind one interface:
 *   1. Electron  — window.api (preload bridge) → IPC → JSON files in userData
 *   2. Browser   — IndexedDB (with one-time migration from localStorage)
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
  readonly backend: 'electron' | 'indexedDB' | 'localStorage' | 'none';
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
/* Browser backend — IndexedDB avoids the small per-origin localStorage quota. */

const BROWSER_DB_NAME = 'bitpads-browser';
const BROWSER_DB_VERSION = 1;
const NOTE_STORE = 'notes';
const FOLDER_STORE = 'folders';
const META_STORE = 'meta';
let browserDbPromise: Promise<IDBDatabase> | null = null;
let migratedDbPromise: Promise<IDBDatabase> | null = null;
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

function openBrowserDb(): Promise<IDBDatabase> {
  if (browserDbPromise) return browserDbPromise;
  const pending = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(BROWSER_DB_NAME, BROWSER_DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(NOTE_STORE)) database.createObjectStore(NOTE_STORE, { keyPath: 'id' });
      if (!database.objectStoreNames.contains(FOLDER_STORE)) database.createObjectStore(FOLDER_STORE, { keyPath: 'id' });
      if (!database.objectStoreNames.contains(META_STORE)) database.createObjectStore(META_STORE);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open browser note storage.'));
    request.onblocked = () => reject(new Error('Browser note storage is blocked by another open BitPads tab.'));
  }).catch((error) => {
    browserDbPromise = null;
    throw error;
  });
  browserDbPromise = pending;
  return pending;
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Browser note storage request failed.'));
  });
}

function idbTransactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Browser note storage write failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Browser note storage write was aborted.'));
  });
}

async function getBrowserDb(): Promise<IDBDatabase> {
  if (migratedDbPromise) return migratedDbPromise;
  migratedDbPromise = (async () => {
    const database = await openBrowserDb();
    const check = database.transaction(META_STORE, 'readonly');
    const migrated = await idbRequest(check.objectStore(META_STORE).get('localStorage-migrated'));
    if (migrated) return database;

    const legacyNoteKeys = lsKeys(NOTE_PREFIX);
    const legacyFolderKeys = lsKeys(FOLDER_PREFIX);
    const legacyNotes = legacyNoteKeys.map((key) => lsRead<Note>(key)).filter((note): note is Note => !!note?.id);
    const legacyFolders = legacyFolderKeys.map((key) => lsRead<Folder>(key)).filter((folder): folder is Folder => !!folder?.id);
    const transaction = database.transaction([NOTE_STORE, FOLDER_STORE, META_STORE], 'readwrite');
    const notes = transaction.objectStore(NOTE_STORE);
    const folders = transaction.objectStore(FOLDER_STORE);
    for (const note of legacyNotes) notes.put(note);
    for (const folder of legacyFolders) folders.put(folder);
    transaction.objectStore(META_STORE).put(true, 'localStorage-migrated');
    await idbTransactionDone(transaction);

    // Remove only note and folder payloads after the transaction commits. This
    // frees localStorage space for preferences without risking the migration.
    try {
      for (const key of legacyNoteKeys) window.localStorage.removeItem(key);
      for (const key of legacyFolderKeys) window.localStorage.removeItem(key);
    } catch (error) {
      console.warn('[bitpad] legacy browser note cleanup deferred:', error);
    }
    return database;
  })().catch((error) => {
    migratedDbPromise = null;
    throw error;
  });
  return migratedDbPromise;
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const database = await getBrowserDb();
  const transaction = database.transaction(storeName, 'readonly');
  return idbRequest(transaction.objectStore(storeName).getAll());
}

async function idbGet<T>(storeName: string, id: string): Promise<T | null> {
  const database = await getBrowserDb();
  const transaction = database.transaction(storeName, 'readonly');
  return (await idbRequest(transaction.objectStore(storeName).get(id))) ?? null;
}

async function idbPut(storeName: string, value: unknown): Promise<void> {
  const database = await getBrowserDb();
  const transaction = database.transaction(storeName, 'readwrite');
  transaction.objectStore(storeName).put(value);
  await idbTransactionDone(transaction);
}

async function idbDelete(storeName: string, id: string): Promise<void> {
  const database = await getBrowserDb();
  const transaction = database.transaction(storeName, 'readwrite');
  transaction.objectStore(storeName).delete(id);
  await idbTransactionDone(transaction);
}

const indexedDbBackend: Omit<DbApi, 'backend' | 'apiConnected'> = {
  listFolders: async () => {
    const folders = await idbGetAll<Folder>(FOLDER_STORE);
    return folders.map((f) => ({
        id: f.id,
        title: f.title || 'Untitled Folder',
        color: f.color || DEFAULT_FOLDER_COLOR,
        createdAt: f.createdAt ?? Date.now(),
        updatedAt: f.updatedAt ?? f.createdAt ?? Date.now(),
      })).sort((a, b) => b.createdAt - a.createdAt);
  },

  createFolder: async (folder) => {
    const id = folder.id || uid();
    const now = Date.now();
    await idbPut(FOLDER_STORE, {
      id,
      title: folder.title || 'Untitled Folder',
      color: folder.color || DEFAULT_FOLDER_COLOR,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  },

  saveFolder: async (folder) => {
    await idbPut(FOLDER_STORE, { ...folder, updatedAt: Date.now() });
  },

  deleteFolder: async (id) => {
    await idbDelete(FOLDER_STORE, id);
  },

  listNotes: async () => {
    const notes = await idbGetAll<Note>(NOTE_STORE);
    return notes.map((n) => ({
        id: n.id,
        title: n.title || 'Untitled',
        updatedAt: n.updatedAt ?? n.createdAt ?? Date.now(),
        folderId: n.folderId ?? null,
      })).sort((a, b) => b.updatedAt - a.updatedAt);
  },

  getNote: async (id) => idbGet<Note>(NOTE_STORE, id),

  createNote: async (note) => {
    const id = note.id || uid();
    const now = Date.now();
    await idbPut(NOTE_STORE, {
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
    await idbPut(NOTE_STORE, { ...note, updatedAt: note.updatedAt ?? Date.now() });
  },

  deleteNote: async (id) => {
    await idbDelete(NOTE_STORE, id);
  },
};

const localStorageFallback: Omit<DbApi, 'backend' | 'apiConnected'> = {
  listFolders: async () => lsKeys(FOLDER_PREFIX)
    .map((key) => lsRead<Folder>(key))
    .filter((folder): folder is Folder => !!folder?.id)
    .map((folder) => ({
      id: folder.id,
      title: folder.title || 'Untitled Folder',
      color: folder.color || DEFAULT_FOLDER_COLOR,
      createdAt: folder.createdAt ?? Date.now(),
      updatedAt: folder.updatedAt ?? folder.createdAt ?? Date.now(),
    }))
    .sort((a, b) => b.createdAt - a.createdAt),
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
  saveFolder: async (folder) => lsWrite(`${FOLDER_PREFIX}${folder.id}`, { ...folder, updatedAt: Date.now() }),
  deleteFolder: async (id) => { window.localStorage.removeItem(`${FOLDER_PREFIX}${id}`); },
  listNotes: async () => lsKeys(NOTE_PREFIX)
    .map((key) => lsRead<Note>(key))
    .filter((note): note is Note => !!note?.id)
    .map((note) => ({
      id: note.id,
      title: note.title || 'Untitled',
      updatedAt: note.updatedAt ?? note.createdAt ?? Date.now(),
      folderId: note.folderId ?? null,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt),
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
  saveNote: async (note) => lsWrite(`${NOTE_PREFIX}${note.id}`, { ...note, updatedAt: note.updatedAt ?? Date.now() }),
  deleteNote: async (id) => { window.localStorage.removeItem(`${NOTE_PREFIX}${id}`); },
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
const hasIndexedDb = typeof window !== 'undefined' && !!window.indexedDB;

export const db: DbApi = {
  backend: bridgeApi
    ? 'electron'
    : hasIndexedDb
      ? 'indexedDB'
      : typeof window !== 'undefined' && 'localStorage' in window ? 'localStorage' : 'none',
  apiConnected: !!bridgeApi,
  ...(bridgeApi ? electronBackend(bridgeApi) : hasIndexedDb ? indexedDbBackend : localStorageFallback),
};

if (db.backend === 'indexedDB') {
  console.info('[bitpad] Electron bridge not found — using IndexedDB browser storage.');
} else if (db.backend === 'localStorage') {
  console.warn('[bitpad] IndexedDB is unavailable — using quota-limited localStorage.');
}
