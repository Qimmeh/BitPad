/* backend/src/main.ts — Electron main process.
 *
 * Window lifecycle + local-first note persistence. Notes are stored as
 * individual JSON files under the app's userData directory. Authenticated
 * cloud sync is handled in the renderer so Supabase RLS sees the user session.
 */
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const NOTES_DIR = path.join(app.getPath('userData'), 'notes');
const FOLDERS_DIR = path.join(app.getPath('userData'), 'folders');

function ensureNotesDir() {
  if (!fs.existsSync(NOTES_DIR)) fs.mkdirSync(NOTES_DIR, { recursive: true });
}

function ensureFoldersDir() {
  if (!fs.existsSync(FOLDERS_DIR)) fs.mkdirSync(FOLDERS_DIR, { recursive: true });
}

function recordPath(directory: string, id: unknown) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
    throw new Error('Invalid record id');
  }
  const base = path.resolve(directory);
  const target = path.resolve(base, `${id}.json`);
  if (path.dirname(target) !== base) throw new Error('Invalid record id');
  return target;
}

function notePath(id: string) {
  return recordPath(NOTES_DIR, id);
}

function folderPath(id: string) {
  return recordPath(FOLDERS_DIR, id);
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
  // Set the desktop design scale in Electron itself so it is applied before
  // the renderer mounts. App.tsx can then layer the user's fine adjustment on
  // top of this baseline.
  mainWindow.webContents.setZoomFactor(2.7);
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
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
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
