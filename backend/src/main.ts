/* backend/src/main.ts — Electron main process.
 *
 * Window lifecycle + local-first note persistence. Notes are stored as
 * individual JSON files under the app's userData directory (offline-first,
 * Notability-style). Supabase sync runs on startup and on app focus so the
 * notebook travels across devices like iCloud.
 */
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const NOTES_DIR = path.join(app.getPath('userData'), 'notes');
const FOLDERS_DIR = path.join(app.getPath('userData'), 'folders');
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY ?? '';

function ensureNotesDir() {
  if (!fs.existsSync(NOTES_DIR)) fs.mkdirSync(NOTES_DIR, { recursive: true });
}

function ensureFoldersDir() {
  if (!fs.existsSync(FOLDERS_DIR)) fs.mkdirSync(FOLDERS_DIR, { recursive: true });
}

function notePath(id: string) {
  return path.join(NOTES_DIR, `${id}.json`);
}

function folderPath(id: string) {
  return path.join(FOLDERS_DIR, `${id}.json`);
}

async function sbfetch(input: string, init: RequestInit = {}) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error('supabase not configured');
  return fetch(`${SUPABASE_URL}${input}`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
    ...init,
  });
}

let mainWindow: BrowserWindow | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'BitPads',
    backgroundColor: '#0F1523',
    frame: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = process.env.NODE_ENV === 'development';
  const load = async () => {
    if (isDev) {
      for (let i = 0; i < 50; i++) {
        try {
          await fetch('http://localhost:5173/', { method: 'HEAD' });
          mainWindow!.loadURL('http://localhost:5173');
          mainWindow!.webContents.openDevTools();
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 200));
        }
      }
      mainWindow!.loadURL('http://localhost:5173');
    } else {
      mainWindow!.loadFile(path.join(__dirname, '../../dist/frontend/index.html'));
    }
  };
  load();

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  ensureNotesDir();
  ensureFoldersDir();
  createWindow();
  await syncFromCloud();
});

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
  await syncFromCloud();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/* ---------- IPC: notes ---------- */

ipcMain.handle('notes:list', async () => {
  ensureNotesDir();
  const files = fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.json'));
  const records: Array<{ id: string; title: string; updatedAt: number; folderId: string | null }> = [];
  for (const f of files) {
    try {
      const raw = fs.readFileSync(notePath(f.replace('.json', '')), 'utf8');
      const note = JSON.parse(raw);
      records.push({
        id: note.id,
        title: note.title || 'Untitled',
        updatedAt: note.updatedAt,
        folderId: note.folderId ?? null,
      });
    } catch {
      /* skip corrupt files */
    }
  }
  records.sort((a, b) => b.updatedAt - a.updatedAt);
  return records;
});

ipcMain.handle('notes:get', async (_e, id: string) => {
  try {
    const raw = fs.readFileSync(notePath(id), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
});

ipcMain.handle('notes:create', async (_e, note: any) => {
  ensureNotesDir();
  const id = note.id || crypto.randomUUID();
  const full = { ...note, id, updatedAt: Date.now(), createdAt: Date.now(), folderId: note.folderId ?? null };
  fs.writeFileSync(notePath(id), JSON.stringify(full, null, 2));
  return id;
});

ipcMain.handle('notes:save', async (_e, note: any) => {
  ensureNotesDir();
  const full = { ...note, updatedAt: Date.now() };
  fs.writeFileSync(notePath(note.id), JSON.stringify(full, null, 2));
  /* fire-and-forget cloud push */
  void pushNotes([full]);
  return { ok: true };
});

ipcMain.handle('notes:delete', async (_e, id: string) => {
  try {
    fs.unlinkSync(notePath(id));
  } catch {
    /* ignore missing */
  }
  return { ok: true };
});

/* ---------- IPC: Notability import/export ---------- */

import { decodeNoteFile, encodeNoteFile } from '../../shared/src/notability';

ipcMain.handle('notability:import', async (_e, buffer: ArrayBuffer): Promise<{ notes: any[]; folders: any[] }> => {
  try {
    const result = await decodeNoteFile(buffer);
    return result;
  } catch (err) {
    console.error('[bitpad] Notability import error:', err);
    return { notes: [], folders: [] };
  }
});

ipcMain.handle('notability:export', async (_e, notes: any[]): Promise<Uint8Array> => {
  try {
    const zipBuffer = await encodeNoteFile(notes);
    return zipBuffer;
  } catch (err) {
    console.error('[bitpad] Notability export error:', err);
    return new Uint8Array(0);
  }
});

ipcMain.handle('notability:saveExport', async (_e, payload: { buffer: ArrayBuffer; filename: string }): Promise<{ ok: boolean; canceled?: boolean; path?: string }> => {
  try {
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: payload.filename,
      title: 'Export BitPads note as Notability .note',
      filters: [{ name: 'Notability note', extensions: ['note'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(result.filePath, Buffer.from(payload.buffer));
    return { ok: true, path: result.filePath };
  } catch (err) {
    console.error('[bitpad] Notability saveExport error:', err);
    return { ok: false };
  }
});

/* ---------- IPC: folders ---------- */

ipcMain.handle('folders:list', async () => {
  ensureFoldersDir();
  const files = fs.readdirSync(FOLDERS_DIR).filter((f) => f.endsWith('.json'));
  const records: Array<{ id: string; title: string; color?: string; createdAt: number; updatedAt?: number }> = [];
  for (const f of files) {
    try {
      const raw = fs.readFileSync(folderPath(f.replace('.json', '')), 'utf8');
      const folder = JSON.parse(raw);
      records.push({
        id: folder.id,
        title: folder.title || 'Untitled Folder',
        color: folder.color || '#FACC15',
        createdAt: folder.createdAt,
        updatedAt: folder.updatedAt ?? folder.createdAt,
      });
    } catch {
      /* skip corrupt files */
    }
  }
  records.sort((a, b) => b.createdAt - a.createdAt);
  return records;
});

ipcMain.handle('folders:create', async (_e, folder: any) => {
  ensureFoldersDir();
  const id = folder.id || crypto.randomUUID();
  const full = { ...folder, id, createdAt: Date.now(), updatedAt: Date.now() };
  fs.writeFileSync(folderPath(id), JSON.stringify(full, null, 2));
  return id;
});

ipcMain.handle('folders:save', async (_e, folder: any) => {
  ensureFoldersDir();
  const full = { ...folder, updatedAt: Date.now() };
  fs.writeFileSync(folderPath(folder.id), JSON.stringify(full, null, 2));
  return { ok: true };
});

ipcMain.handle('folders:delete', async (_e, id: string) => {
  try {
    fs.unlinkSync(folderPath(id));
  } catch {
    /* ignore missing */
  }
  return { ok: true };
});

/* ---------- Cloud sync (iCloud equivalent) ---------- */

async function pushNotes(notes: any[]) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
  for (const note of notes) {
    try {
      await sbfetch(`/rest/v1/notes?id=eq.${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: note.title,
          strokes: JSON.stringify(note.strokes),
          updated_at: new Date(note.updatedAt).toISOString(),
        }),
      });
    } catch {
      try {
        await sbfetch('/rest/v1/notes', {
          method: 'POST',
          body: JSON.stringify({
            id: note.id,
            title: note.title,
            strokes: JSON.stringify(note.strokes),
            updated_at: new Date(note.updatedAt).toISOString(),
          }),
        });
      } catch {
        /* best-effort sync */
      }
    }
  }
}

async function pullNotes(): Promise<any[]> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return [];
  try {
    const res = await sbfetch('/rest/v1/notes?select=*&order=updated_at.desc');
    if (!res.ok) return [];
    return (await res.json()) as any[];
  } catch {
    return [];
  }
}

async function syncFromCloud() {
  try {
    const cloudNotes = await pullNotes();
    if (!cloudNotes.length) return;
    ensureNotesDir();
    const existing = new Set(
      fs.readdirSync(NOTES_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace('.json', '')),
    );
    let wrote = 0;
    for (const note of cloudNotes) {
      if (!existing.has(note.id)) {
        fs.writeFileSync(notePath(note.id), JSON.stringify(note, null, 2));
        wrote++;
      }
    }
    if (wrote) console.log(`[bitpad] synced ${wrote} note(s) from cloud`);
  } catch {
    /* best-effort sync; ignore failures */
  }
}

/* ---------- IPC: window controls ---------- */

ipcMain.handle('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.handle('window:close', () => {
  if (mainWindow) mainWindow.close();
});
