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

const noteContent = (note: Note) => ({
  title: note.title, strokes: note.strokes ?? [], texts: note.texts ?? [], folderId: note.folderId ?? null,
  paperStyle: note.paperStyle ?? null, pageCount: note.pageCount ?? null,
  pageBackgrounds: note.pageBackgrounds ?? null, attachment: note.attachment ?? null, images: note.images ?? null,
});

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

async function hashNote(note: Note): Promise<string> {
  const bytes = new TextEncoder().encode(stableJson(noteContent(note)));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, '0')).join('');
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
  const remoteById = new Map((remoteNotes.data ?? []).map((row) => [row.id as string, row]));
  const noteMap = new Map<string, Note>();
  const folderMap = new Map(folders.map((folder) => [folder.id, folder]));
  for (const row of remoteFolders.data ?? []) {
    const local = folderMap.get(row.id);
    if (!local || toMs(row.updated_at) > (local.updatedAt ?? local.createdAt)) {
      folderMap.set(row.id, { id: row.id, title: row.title, color: row.color, createdAt: toMs(row.created_at), updatedAt: toMs(row.updated_at) });
    }
  }
  const fromRow = (row: any): Note => ({
    id: row.id, title: row.title, strokes: row.strokes ?? [], texts: row.texts ?? [],
    folderId: row.folder_id ?? null, paperStyle: row.paper_style ?? undefined,
    pageCount: row.page_count ?? undefined, createdAt: toMs(row.created_at), updatedAt: toMs(row.updated_at),
    pageBackgrounds: row.page_backgrounds ?? undefined, attachment: row.attachment ?? undefined,
    images: row.images ?? undefined,
    syncState: { revision: Number(row.revision ?? 1), contentHash: String(row.content_hash ?? '') },
  });
  const toRow = (note: Note, contentHash: string) => ({
    id: note.id, owner_id: ownerId, title: note.title, strokes: note.strokes ?? [], texts: note.texts ?? [],
    folder_id: note.folderId ?? null, paper_style: note.paperStyle ?? null, page_count: note.pageCount ?? null,
    page_backgrounds: note.pageBackgrounds ?? null, attachment: note.attachment ?? null, images: note.images ?? null,
    content_hash: contentHash, created_at: new Date(note.createdAt).toISOString(),
  });
  const conflicts: Note[] = [];
  const saveConflictCopy = async (source: Note) => {
    const copy: Note = { ...source, id: crypto.randomUUID(), title: `${source.title} (Conflict copy)`, syncState: undefined };
    const contentHash = await hashNote(copy);
    const { data, error } = await supabase!.from('notes').insert(toRow(copy, contentHash)).select('*').single();
    if (error) throw error;
    const saved = fromRow(data);
    conflicts.push(saved);
    noteMap.set(saved.id, saved);
  };

  for (const local of notes) {
    if (deletedIds.has(local.id)) continue;
    const localHash = await hashNote(local);
    const remote = remoteById.get(local.id);
    if (!remote) {
      const { data, error } = await supabase.from('notes').insert(toRow(local, localHash)).select('*').single();
      if (error) throw error;
      noteMap.set(local.id, fromRow(data));
      continue;
    }

    const cloud = fromRow(remote);
    const remoteHash = cloud.syncState?.contentHash || await hashNote(cloud);
    cloud.syncState = { revision: cloud.syncState!.revision, contentHash: remoteHash };
    const baseline = local.syncState;
    if (!baseline) {
      if (localHash === remoteHash) noteMap.set(local.id, cloud);
      else {
        // A pre-revision client has no trustworthy baseline. Preserve both copies.
        noteMap.set(local.id, cloud);
        await saveConflictCopy(local);
      }
      continue;
    }

    const localChanged = localHash !== baseline.contentHash;
    const remoteChanged = cloud.syncState!.revision !== baseline.revision || remoteHash !== baseline.contentHash;
    if (localChanged && remoteChanged && localHash !== remoteHash) {
      noteMap.set(local.id, cloud);
      await saveConflictCopy(local);
    } else if (!localChanged) {
      noteMap.set(local.id, cloud);
    } else if (localHash === remoteHash) {
      noteMap.set(local.id, cloud);
    } else {
      const { data, error } = await supabase.from('notes').update({
        title: local.title, strokes: local.strokes ?? [], texts: local.texts ?? [], folder_id: local.folderId ?? null,
        paper_style: local.paperStyle ?? null,
        page_count: local.pageCount ?? null, page_backgrounds: local.pageBackgrounds ?? null,
        attachment: local.attachment ?? null, images: local.images ?? null, content_hash: localHash,
      }).eq('owner_id', ownerId).eq('id', local.id).eq('revision', baseline.revision).select('*').maybeSingle();
      if (error) throw error;
      if (data) {
        noteMap.set(local.id, fromRow(data));
      } else {
        // Another device committed between our read and write. Keep our edit.
        noteMap.set(local.id, cloud);
        await saveConflictCopy(local);
      }
    }
  }
  for (const row of remoteNotes.data ?? []) {
    if (!deletedIds.has(row.id) && !noteMap.has(row.id)) noteMap.set(row.id, fromRow(row));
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
  return { notes: mergedNotes, folders: mergedFolders, deletedNoteIds: [...deletedIds], conflicts };
}
