/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';
import type { Folder, Note } from '@/types';

export type AiChatMessage = { role: 'user' | 'assistant'; content: string };

const url = import.meta.env.VITE_SUPABASE_URL ?? '';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

export const supabase = url && key ? createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

const DELETED_NOTES_KEY = 'bitpads-deleted-notes-v1';
const RESTORED_NOTES_KEY = 'bitpads-restored-notes-v1';

export function getDeletedNoteIds(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(DELETED_NOTES_KEY) || '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberDeletedNote(id: string) {
  try {
    const restored = new Set(getRestoredNoteIds());
    restored.delete(id);
    localStorage.setItem(RESTORED_NOTES_KEY, JSON.stringify([...restored]));
    const deleted = new Set(getDeletedNoteIds());
    deleted.add(id);
    localStorage.setItem(DELETED_NOTES_KEY, JSON.stringify([...deleted]));
  } catch (error) {
    console.error('[bitpad] failed to persist note deletion for cloud sync:', error);
  }
}

export function clearDeletedNotes(ids: string[]) {
  if (!ids.length) return;
  const removed = new Set(ids);
  try {
    localStorage.setItem(DELETED_NOTES_KEY, JSON.stringify(getDeletedNoteIds().filter((id) => !removed.has(id))));
  } catch (error) {
    console.error('[bitpad] failed to clear synced note deletions:', error);
  }
}

export function getRestoredNoteIds(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(RESTORED_NOTES_KEY) || '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberRestoredNote(id: string) {
  try {
    const deleted = new Set(getDeletedNoteIds());
    deleted.delete(id);
    localStorage.setItem(DELETED_NOTES_KEY, JSON.stringify([...deleted]));
    const restored = new Set(getRestoredNoteIds());
    restored.add(id);
    localStorage.setItem(RESTORED_NOTES_KEY, JSON.stringify([...restored]));
  } catch (error) {
    console.error('[bitpad] failed to persist note restore for cloud sync:', error);
  }
}

export function clearRestoredNotes(ids: string[]) {
  if (!ids.length) return;
  const removed = new Set(ids);
  try {
    localStorage.setItem(RESTORED_NOTES_KEY, JSON.stringify(getRestoredNoteIds().filter((id) => !removed.has(id))));
  } catch (error) {
    console.error('[bitpad] failed to clear synced note restores:', error);
  }
}

export async function deleteCloudNotes(ownerId: string, ids: string[]) {
  if (!supabase || !ids.length) return;
  const { error: tombstoneError } = await supabase.from('note_deletions').upsert(
    ids.map((note_id) => ({ owner_id: ownerId, note_id, deleted_at: new Date().toISOString() })),
    { onConflict: 'owner_id,note_id' },
  );
  if (tombstoneError) throw tombstoneError;
  const { error } = await supabase.from('notes').delete().eq('owner_id', ownerId).in('id', ids);
  if (error) throw error;
}

async function restoreCloudNoteDeletions(ownerId: string, ids: string[]) {
  if (!supabase || !ids.length) return;
  const { error } = await supabase.from('note_deletions').delete().eq('owner_id', ownerId).in('note_id', ids);
  if (error) throw error;
}

export async function loadAiChatHistory(ownerId: string, noteId: string): Promise<AiChatMessage[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('ai_chat_histories')
    .select('messages')
    .eq('owner_id', ownerId)
    .eq('note_id', noteId)
    .maybeSingle();
  if (error) throw error;
  return Array.isArray(data?.messages) ? data.messages as AiChatMessage[] : null;
}

const aiChatSaveQueues = new Map<string, Promise<void>>();

export function saveAiChatHistory(ownerId: string, noteId: string, messages: AiChatMessage[]): Promise<void> {
  if (!supabase) return Promise.resolve();
  const queueKey = `${ownerId}:${noteId}`;
  const previous = aiChatSaveQueues.get(queueKey) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    const { error } = await supabase!.from('ai_chat_histories').upsert({
      owner_id: ownerId,
      note_id: noteId,
      messages,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_id,note_id' });
    if (error) throw error;
  });
  aiChatSaveQueues.set(queueKey, next);
  return next;
}

export async function requestEmailSignInLink(email: string) {
  if (!supabase) throw new Error('Account sync is not configured yet.');
  const redirectTo = window.location.protocol === 'http:' || window.location.protocol === 'https:'
    ? window.location.origin
    : undefined;
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true, ...(redirectTo ? { emailRedirectTo: redirectTo } : {}) },
  });
  if (error) throw error;
}

export async function signInWithGoogle() {
  if (!supabase) throw new Error('Account sync is not configured yet.');
  const redirectTo = window.location.protocol === 'http:' || window.location.protocol === 'https:'
    ? window.location.origin
    : undefined;
  if (!redirectTo) throw new Error('Google sign-in is available from the BitPads web app.');
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo },
  });
  if (error) throw error;
}

export async function verifyPastedEmailSignInLink(value: string) {
  if (!supabase) throw new Error('Account sync is not configured yet.');
  if (value.length > 8192) throw new Error('That link is too long. Paste the sign-in link directly from the email.');

  // Accept a URL copied from the email, an HTML-escaped URL, or a Markdown link.
  const normalized = value.trim().replace(/&amp;/gi, '&');
  const linkText = normalized.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[),.;\]]+$/, '') ?? normalized;
  let initial: URL;
  try {
    initial = new URL(linkText);
  } catch {
    throw new Error('Paste the full sign-in link from the email.');
  }

  const expectedOrigin = new URL(url).origin;
  const candidates = [initial];
  let verificationLink: URL | undefined;
  for (let index = 0; index < candidates.length && index < 8; index++) {
    const candidate = candidates[index];
    if (candidate.origin === expectedOrigin && candidate.pathname.endsWith('/auth/v1/verify')) {
      verificationLink = candidate;
      break;
    }
    for (const value of candidate.searchParams.values()) {
      if (!/^https?:\/\//i.test(value)) continue;
      try { candidates.push(new URL(value)); } catch { /* Ignore unrelated tracking parameters. */ }
    }
  }

  const tokenHash = verificationLink?.searchParams.get('token_hash') ?? verificationLink?.searchParams.get('token');
  const type = verificationLink?.searchParams.get('type');
  if (!tokenHash || (type !== 'magiclink' && type !== 'email')) {
    throw new Error('Paste the original sign-in link from the email. If you already opened it in Safari, request a new link and paste it here without opening it.');
  }

  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes('expired') || message.includes('invalid')) {
      throw new Error('This sign-in link has expired or was already used. Request a new link, then copy it from your email without opening it and paste it here.');
    }
    throw error;
  }
}

export async function syncWorkspace(ownerId: string, notes: Note[], folders: Folder[], deletedNoteIds: string[] = [], restoredNoteIds: string[] = []) {
  if (!supabase) return;
  await deleteCloudNotes(ownerId, deletedNoteIds);
  await restoreCloudNoteDeletions(ownerId, restoredNoteIds);
  const [remoteNotes, remoteFolders, remoteDeletions] = await Promise.all([
    supabase.from('notes').select('*').eq('owner_id', ownerId),
    supabase.from('folders').select('*').eq('owner_id', ownerId),
    supabase.from('note_deletions').select('note_id').eq('owner_id', ownerId),
  ]);
  if (remoteNotes.error) throw remoteNotes.error;
  if (remoteFolders.error) throw remoteFolders.error;
  if (remoteDeletions.error) throw remoteDeletions.error;

  const deletedIds = new Set([
    ...deletedNoteIds,
    ...(remoteDeletions.data ?? []).map((row) => row.note_id as string),
  ]);
  // Sweep any stale cloud copies left behind by a client that synced before it
  // learned about the shared tombstone.
  const tombstonedRemoteIds = [...deletedIds].filter((id) => (remoteNotes.data ?? []).some((row) => row.id === id));
  if (tombstonedRemoteIds.length) {
    const { error } = await supabase.from('notes').delete().eq('owner_id', ownerId).in('id', tombstonedRemoteIds);
    if (error) throw error;
  }

  const toMs = (value: unknown) => typeof value === 'number' ? value : Date.parse(String(value ?? '')) || 0;
  const noteMap = new Map(notes.filter((note) => !deletedIds.has(note.id)).map((note) => [note.id, note]));
  const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
  for (const row of remoteFolders.data ?? []) {
    const local = folderMap.get(row.id);
    if (!local || toMs(row.updated_at) > (local.updatedAt ?? local.createdAt)) {
      folderMap.set(row.id, { id: row.id, title: row.title, color: row.color, createdAt: toMs(row.created_at), updatedAt: toMs(row.updated_at) });
    }
  }
  for (const row of remoteNotes.data ?? []) {
    if (deletedIds.has(row.id)) continue;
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
  return { notes: mergedNotes, folders: mergedFolders, deletedNoteIds: [...deletedIds] };
}
