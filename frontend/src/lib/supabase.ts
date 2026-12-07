/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import type { Folder, Note } from '@/types';

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export async function requestEmailSignInCode(email: string) {
  if (!supabase) throw new Error('Account sync is not configured yet.');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyEmailSignInCode(email: string, token: string) {
  if (!supabase) throw new Error('Account sync is not configured yet.');
  const { error } = await supabase.auth.verifyOtp({ email, token: token.trim(), type: 'email' });
  if (error) throw error;
}

export async function syncWorkspace(ownerId: string, notes: Note[], folders: Folder[]) {
  if (!supabase) return;
  const [remoteNotes, remoteFolders] = await Promise.all([
    supabase.from('notes').select('*').eq('owner_id', ownerId),
    supabase.from('folders').select('*').eq('owner_id', ownerId),
  ]);
  if (remoteNotes.error) throw remoteNotes.error;
  if (remoteFolders.error) throw remoteFolders.error;

  const toMs = (value: unknown) => typeof value === 'number' ? value : Date.parse(String(value ?? '')) || 0;
  const noteMap = new Map(notes.map((note) => [note.id, note]));
  const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
  for (const row of remoteFolders.data ?? []) {
    const local = folderMap.get(row.id);
    if (!local || toMs(row.updated_at) > (local.updatedAt ?? local.createdAt)) {
      folderMap.set(row.id, { id: row.id, title: row.title, color: row.color, createdAt: toMs(row.created_at), updatedAt: toMs(row.updated_at) });
    }
  }
  for (const row of remoteNotes.data ?? []) {
    const local = noteMap.get(row.id);
    if (!local || toMs(row.updated_at) > (local.updatedAt ?? local.createdAt)) {
      noteMap.set(row.id, {
        id: row.id, title: row.title, strokes: row.strokes ?? [], texts: row.texts ?? [],
        folderId: row.folder_id ?? null, paperStyle: row.paper_style ?? undefined,
        pageCount: row.page_count ?? undefined, createdAt: toMs(row.created_at), updatedAt: toMs(row.updated_at),
        pageBackgrounds: row.page_backgrounds ?? undefined, attachment: row.attachment ?? undefined,
      });
    }
  }
  const mergedNotes = [...noteMap.values()];
  const mergedFolders = [...folderMap.values()];
  if (mergedFolders.length) {
    const { error } = await supabase.from('folders').upsert(mergedFolders.map((f) => ({
      id: f.id, owner_id: ownerId, title: f.title, color: f.color,
      created_at: new Date(f.createdAt).toISOString(), updated_at: new Date(f.updatedAt ?? f.createdAt).toISOString(),
    })));
    if (error) throw error;
  }
  if (mergedNotes.length) {
    const { error } = await supabase.from('notes').upsert(mergedNotes.map((n) => ({
      id: n.id, owner_id: ownerId, title: n.title, strokes: n.strokes ?? [], texts: n.texts ?? [],
      folder_id: n.folderId ?? null, paper_style: n.paperStyle ?? null, page_count: n.pageCount ?? null,
      page_backgrounds: n.pageBackgrounds ?? null, attachment: n.attachment ?? null,
      created_at: new Date(n.createdAt).toISOString(), updated_at: new Date(n.updatedAt).toISOString(),
    })));
    if (error) throw error;
  }
  return { notes: mergedNotes, folders: mergedFolders };
}
