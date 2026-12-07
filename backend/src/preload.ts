/* backend/src/preload.ts — contextBridge exposing a typed API to the renderer.
 *
 * The renderer never touches the filesystem directly; every note/folder
 * operation goes through IPC to the main process (local-first, secure by default).
 */
import { contextBridge, ipcRenderer, webFrame } from 'electron';

export type Note = {
  id: string;
  title: string;
  strokes: any[];
  updatedAt: number;
  createdAt: number;
  folderId: string | null;
};

export type Folder = {
  id: string;
  title: string;
  color: string;
  createdAt: number;
  updatedAt: number;
};

const api = {
  setAppZoom: (factor: number) => webFrame.setZoomFactor(factor),
  /* Folders */
  listFolders: () => ipcRenderer.invoke('folders:list'),
  createFolder: (folder: Partial<Folder> & { title?: string }) =>
    ipcRenderer.invoke('folders:create', folder),
  saveFolder: (folder: Folder) => ipcRenderer.invoke('folders:save', folder),
  deleteFolder: (id: string) => ipcRenderer.invoke('folders:delete', id),

  /* Notes */
  listNotes: () => ipcRenderer.invoke('notes:list'),
  getNote: (id: string) => ipcRenderer.invoke('notes:get', id),
  createNote: (note: Omit<Note, 'id'>) => ipcRenderer.invoke('notes:create', note),
  saveNote: (note: Note) => ipcRenderer.invoke('notes:save', note),
  deleteNote: (id: string) => ipcRenderer.invoke('notes:delete', id),

  /* Window controls */
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  /* Notability import/export */
  notabilityImport: (buffer: ArrayBuffer) => ipcRenderer.invoke('notability:import', buffer),
  notabilityExport: (notes: any[]) => ipcRenderer.invoke('notability:export', notes),
  notabilitySaveExport: (payload: { buffer: Uint8Array; filename: string }) =>
    ipcRenderer.invoke('notability:saveExport', payload),
};

contextBridge.exposeInMainWorld('api', api);

declare global {
  interface Window {
    api: typeof api;
  }
}
