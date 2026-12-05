/* backend/src/preload.ts — contextBridge exposing a typed API to the renderer.
 *
 * The renderer never touches the filesystem directly; every note operation
 * goes through IPC to the main process (local-first, secure by default).
 */
import { contextBridge, ipcRenderer } from 'electron';

export type Note = {
  id: string;
  title: string;
  strokes: any[];
  updatedAt: number;
  createdAt: number;
};

const api = {
  listNotes: () => ipcRenderer.invoke('notes:list'),
  getNote: (id: string) => ipcRenderer.invoke('notes:get', id),
  createNote: (note: Omit<Note, 'id'>) => ipcRenderer.invoke('notes:create', note),
  saveNote: (note: Note) => ipcRenderer.invoke('notes:save', note),
  deleteNote: (id: string) => ipcRenderer.invoke('notes:delete', id),
};

contextBridge.exposeInMainWorld('api', api);

declare global {
  interface Window {
    api: typeof api;
  }
}
