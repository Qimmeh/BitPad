/* frontend/App.tsx — BitPads shell: frameless titlebar + sidebar + home / notes / gallery / canvas. */
import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import Sidebar from '@/components/Sidebar';
import Canvas from '@/components/Canvas';
import Home from '@/components/Home';
import Gallery from '@/components/Gallery';
import NotesList from '@/components/NotesList';
import ErrorBoundary from '@/components/ErrorBoundary';
import TitleBar from '@/components/TitleBar';
import SettingsPage, { AccountPage } from '@/components/SettingsPage';
import type { Folder, Note, PaperStyle } from '@/types';
import { clearDeletedFolders, clearDeletedNotes, clearRestoredNotes, deleteCloudFolders, deleteCloudNotes, getDeletedFolderIds, getDeletedNoteIds, getRestoredNoteIds, supabase, syncWorkspace } from '@/lib/supabase';
import { getAppZoomMultiplier } from '@/lib/appZoom';
import { AI_SETTINGS_CHANGED_EVENT, saveAiSettingsToCloud, setAiSettingsSyncStatus, syncAiSettingsFromCloud, type AiSettings } from '@/lib/ai-settings';

type View = 'home' | 'notes' | 'canvas' | 'gallery' | 'settings' | 'account';
type NoteSaveStatus = 'saving' | 'local' | 'syncing' | 'synced' | 'offline' | 'save-error' | 'sync-error';

function localNoteVersion(note: Note): string {
  return JSON.stringify({
    title: note.title,
    strokes: note.strokes ?? [],
    texts: note.texts ?? [],
    folderId: note.folderId ?? null,
    paperStyle: note.paperStyle ?? null,
    pageCount: note.pageCount ?? null,
    pageBackgrounds: note.pageBackgrounds ?? null,
    attachment: note.attachment ?? null,
    images: note.images ?? null,
    viewport: note.viewport ?? null,
  });
}

function localFolderVersion(folder: Folder): string {
  return JSON.stringify([folder.title, folder.color, folder.createdAt, folder.updatedAt]);
}

function syncErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const fields = error as Record<string, unknown>;
    const parts = ['message', 'code', 'details', 'hint', 'status', 'statusCode']
      .map((key) => {
        const value = fields[key];
        return value === undefined || value === null || value === '' ? '' : `${key}: ${String(value)}`;
      })
      .filter(Boolean);
    if (parts.length) return parts.join(' · ');
    try {
      return JSON.stringify(error);
    } catch {
      return 'An unrecognized sync error occurred.';
    }
  }
  return String(error);
}

export default function App() {
  const notes = useAppStore((s) => s.notes);
  const folders = useAppStore((s) => s.folders);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const activeFolderId = useAppStore((s) => s.activeFolderId);
  const isLoading = useAppStore((s) => s.isLoading);
  const scanlines = useAppStore((s) => s.scanlines);
  const setNotes = useAppStore((s) => s.setNotes);
  const setFolders = useAppStore((s) => s.setFolders);
  const setActiveNote = useAppStore((s) => s.setActiveNote);
  const setActiveFolder = useAppStore((s) => s.setActiveFolder);
  const setStrokes = useAppStore((s) => s.setStrokes);
  const initHistory = useAppStore((s) => s.initHistory);
  const setLoading = useAppStore((s) => s.setLoading);

  const [initialized, setInitialized] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [view, setView] = useState<View>('home');
  const [previousView, setPreviousView] = useState<Exclude<View, 'canvas'>>('home');
  const [appZoomNotice, setAppZoomNotice] = useState<string | null>(null);
  const [noteSaveStatus, setNoteSaveStatus] = useState<NoteSaveStatus>('local');
  const [noteSyncError, setNoteSyncError] = useState<string | null>(null);
  const [deletedNoteUndos, setDeletedNoteUndos] = useState<Note[]>([]);
  const [appZoom, setAppZoom] = useState(1);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const appZoomRef = useRef(1);
  const cloudSyncing = useRef(false);
  const noteLoadSequence = useRef(0);
  const deletedNoteUndoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const newNoteDrafts = useRef(new Map<string, { title: string; paperStyle?: PaperStyle }>());

  const setZoom = (factor: number) => {
    const next = Math.max(0.5, Math.min(2, Number(factor.toFixed(3))));
    appZoomRef.current = next;
    setAppZoom(next);
    localStorage.setItem('bitpads-app-zoom-v7', String(next));
    if (window.api?.setAppZoom) window.api.setAppZoom(getAppZoomMultiplier() * next);
    else document.documentElement.style.zoom = String(getAppZoomMultiplier() * next);
    setAppZoomNotice(`App size ${Math.round(next * 100)}%`);
    window.setTimeout(() => setAppZoomNotice(null), 1600);
  };

  /* ---------- sync CRT scanlines class on body ---------- */
  useEffect(() => {
    document.body.classList.toggle('scanlines', scanlines);
  }, [scanlines]);

  useEffect(() => {
    // Ignore older saved values that could leave the desktop app below its
    // intended default. The selected size is saved again under v7.
    const storageKey = 'bitpads-app-zoom-v7';
    const savedZoom = Number(localStorage.getItem(storageKey));
    const initialZoom = Number.isFinite(savedZoom) && savedZoom >= 0.5 && savedZoom <= 2 ? savedZoom : 1;
    appZoomRef.current = initialZoom;
    setAppZoom(initialZoom);
    if (window.api?.setAppZoom) window.api.setAppZoom(getAppZoomMultiplier() * initialZoom);
    else document.documentElement.style.zoom = String(getAppZoomMultiplier() * initialZoom);

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
        setQuickQuery('');
        setQuickSearchOpen((open) => !open);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const zoomIn = event.key === '+' || event.key === '=' || event.code === 'NumpadAdd';
      const zoomOut = event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract';
      const reset = event.key === '0' || event.code === 'Numpad0';
      if (!zoomIn && !zoomOut && !reset) return;
      event.preventDefault();
      event.stopPropagation();
      setZoom(reset ? 1 : appZoomRef.current + (zoomIn ? 0.01 : -0.01));
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const discardUntouchedDraft = (id: string | null) => {
    if (!id || !newNoteDrafts.current.has(id)) return;
    const initial = newNoteDrafts.current.get(id)!;
    const note = useAppStore.getState().notes.find((item) => item.id === id);
    const hasContent = !!note && (
      note.strokes.length > 0 ||
      (note.texts?.length ?? 0) > 0 ||
      (note.images?.length ?? 0) > 0 ||
      (note.pageBackgrounds?.length ?? 0) > 0 ||
      !!note.attachment ||
      (note.pageCount ?? 1) > 1 ||
      note.title !== initial.title ||
      note.paperStyle !== initial.paperStyle
    );
    if (!hasContent) useAppStore.getState().deleteNote(id);
    newNoteDrafts.current.delete(id);
  };

  const deleteNoteWithUndo = (note: Note) => {
    if (deletedNoteUndoTimer.current) clearTimeout(deletedNoteUndoTimer.current);
    setDeletedNoteUndos((items) => [...items.filter((item) => item.id !== note.id), note]);
    useAppStore.getState().deleteNote(note.id);
    deletedNoteUndoTimer.current = setTimeout(() => {
      setDeletedNoteUndos([]);
      deletedNoteUndoTimer.current = null;
    }, 6000);
  };

  const undoDeleteNote = () => {
    const note = deletedNoteUndos[deletedNoteUndos.length - 1];
    if (!note) return;
    useAppStore.getState().restoreNote(note);
    setDeletedNoteUndos((items) => items.filter((item) => item.id !== note.id));
    if (deletedNoteUndos.length <= 1) {
      if (deletedNoteUndoTimer.current) clearTimeout(deletedNoteUndoTimer.current);
      deletedNoteUndoTimer.current = null;
    }
  };

  useEffect(() => () => {
    if (deletedNoteUndoTimer.current) clearTimeout(deletedNoteUndoTimer.current);
  }, []);

  /* ---------- boot: load the local-first store once ---------- */
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const [noteRecords, folderRecords] = await Promise.all([
          db.listNotes(),
          db.listFolders(),
        ]);
        if (!mounted) return;

        const folderList: Folder[] = folderRecords.map((f) => ({
          id: f.id,
          title: f.title,
          color: f.color,
          createdAt: f.createdAt,
          updatedAt: f.updatedAt,
        }));
        setFolders(folderList);

        // Hydrate every note before cloud sync starts. Keeping empty metadata
        // placeholders in the store made the sync snapshot prefer those
        // placeholders over IndexedDB's full note bodies, which looked like
        // edits and generated empty notes/conflict copies on every device.
        const loadedNotes = await Promise.all(noteRecords.map(async (record) => {
          const full = await db.getNote(record.id);
          return full ?? {
            id: record.id,
            title: record.title,
            strokes: [],
            updatedAt: record.updatedAt,
            createdAt: record.updatedAt,
            folderId: record.folderId ?? null,
          } satisfies Note;
        }));
        if (!mounted) return;
        const noteList: Note[] = loadedNotes;
        setNotes(noteList);

        /* Activate the most recent note and restore its undo history. */
        const first = noteList[0];
        if (first) {
          setActiveNote(first.id);
          setActiveFolder(first.folderId ?? null);
          initHistory(first.strokes ?? []);
        }
      } catch (err) {
        console.error('[bitpad] init failed:', err);
        if (mounted) setInitError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mounted) {
          setLoading(false);
          setInitialized(true);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [setFolders, setLoading, setNotes, setActiveFolder, setActiveNote, initHistory]);

  /* ---------- account sync: local files remain usable and authoritative offline ---------- */
  useEffect(() => {
    if (!initialized || !supabase) return;
    let disposed = false;
    let currentOwnerId: string | null = null;
    let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
    let realtimeTimer: ReturnType<typeof setTimeout> | null = null;
    let storeTimer: ReturnType<typeof setTimeout> | null = null;
    let aiSettingsTimer: ReturnType<typeof setTimeout> | null = null;
    let aiSettingsSaveInFlight = false;
    let aiSettingsOwnerId: string | null = null;
    let syncRequestedWhileBusy = false;
    let applyingCloudSnapshot = false;
    const performSync = async (ownerId: string) => {
      if (disposed || !navigator.onLine) return;
      if (cloudSyncing.current) {
        syncRequestedWhileBusy = true;
        return;
      }
      cloudSyncing.current = true;
      setNoteSaveStatus('syncing');
      try {
        if (aiSettingsOwnerId !== ownerId) {
          try {
            await syncAiSettingsFromCloud(ownerId);
            aiSettingsOwnerId = ownerId;
          } catch (error) {
            console.warn('[bitpad] AI settings sync deferred:', error);
          }
        }

        const ownerKey = 'bitpads-cloud-owner-v1';
        const previousOwner = localStorage.getItem(ownerKey);
        // A device workspace is linked to its first account to avoid uploading another person's notes.
        if (previousOwner && previousOwner !== ownerId) {
          console.warn('[bitpad] Local workspace is linked to a different account; cloud sync skipped.');
          setNoteSaveStatus('local');
          return;
        }
        localStorage.setItem(ownerKey, ownerId);
        const [noteRows, folderRows] = await Promise.all([db.listNotes(), db.listFolders()]);
        const persistedNotes = (await Promise.all(noteRows.map((row) => db.getNote(row.id)))).filter((n): n is Note => !!n);
        // Include a freshly restored or created note even if its IndexedDB write
        // has not committed yet; otherwise an in-flight sync can drop it again.
        const inMemoryNotes = new Map(useAppStore.getState().notes.map((note) => [note.id, note]));
        const freshestPersistedNotes = persistedNotes.map((note) => {
          const inMemory = inMemoryNotes.get(note.id);
          inMemoryNotes.delete(note.id);
          if (inMemory && inMemory.updatedAt >= note.updatedAt) {
            const bestSyncState =
              note.syncState && (!inMemory.syncState || note.syncState.revision > inMemory.syncState.revision)
                ? note.syncState
                : inMemory.syncState;
            return bestSyncState ? { ...inMemory, syncState: bestSyncState } : inMemory;
          }
          return note;
        });
        const localNotes = [...freshestPersistedNotes, ...inMemoryNotes.values()];
        const inMemoryFolders = new Map(useAppStore.getState().folders.map((folder) => [folder.id, folder]));
        const freshestPersistedFolders = folderRows.map((row) => {
          const inMemory = inMemoryFolders.get(row.id);
          inMemoryFolders.delete(row.id);
          return inMemory && inMemory.updatedAt >= row.updatedAt ? inMemory : { ...row };
        });
        const localFolders: Folder[] = [...freshestPersistedFolders, ...inMemoryFolders.values()];
        const stateAtSnapshot = useAppStore.getState();
        const noteVersionsAtSnapshot = new Map(stateAtSnapshot.notes.map((note) => [note.id, localNoteVersion(note)]));
        const viewportsAtSnapshot = new Map(stateAtSnapshot.notes.map((note) => [note.id, note.viewport]));
        const folderVersionsAtSnapshot = new Map(stateAtSnapshot.folders.map((folder) => [folder.id, localFolderVersion(folder)]));
        const deletedAtSyncStart = getDeletedNoteIds();
        const deletedFoldersAtSyncStart = getDeletedFolderIds();
        const restoredAtSyncStart = getRestoredNoteIds();
        const merged = await syncWorkspace(ownerId, localNotes, localFolders, deletedAtSyncStart, restoredAtSyncStart, deletedFoldersAtSyncStart);
        if (!merged || disposed) return;
        // A deletion can happen while the initial cloud read is in flight. Sweep
        // tombstones again before applying the merge so that stale cloud rows
        // cannot put a just-deleted note back into local state.
        const deletedBeforeApply = getDeletedNoteIds();
        const deletedFoldersBeforeApply = getDeletedFolderIds();
        await deleteCloudNotes(ownerId, deletedBeforeApply);
        await deleteCloudFolders(ownerId, deletedFoldersBeforeApply);
        const deletedSet = new Set(deletedBeforeApply);
        const deletedFoldersSet = new Set(deletedFoldersBeforeApply);
        const reconcileNotes = (candidates: Note[], excluded: Set<string>) => {
          const byId = new Map<string, Note>();
          for (const note of candidates) {
            if (!excluded.has(note.id)) byId.set(note.id, { ...note, viewport: note.viewport ?? viewportsAtSnapshot.get(note.id) });
          }
          for (const live of useAppStore.getState().notes) {
            const snapshot = noteVersionsAtSnapshot.get(live.id);
            if ((snapshot === undefined || localNoteVersion(live) !== snapshot) && !excluded.has(live.id)) {
              const synced = byId.get(live.id);
              const nextSyncState =
                synced?.syncState && (!live.syncState || synced.syncState.revision >= live.syncState.revision)
                  ? synced.syncState
                  : live.syncState;
              byId.set(live.id, nextSyncState ? { ...live, syncState: nextSyncState } : live);
            }
          }
          return [...byId.values()];
        };
        const reconcileFolders = (candidates: Folder[], excluded: Set<string>) => {
          const byId = new Map(candidates.filter((folder) => !excluded.has(folder.id)).map((folder) => [folder.id, folder]));
          for (const live of useAppStore.getState().folders) {
            const snapshot = folderVersionsAtSnapshot.get(live.id);
            if ((snapshot === undefined || localFolderVersion(live) !== snapshot) && !excluded.has(live.id)) byId.set(live.id, live);
          }
          return [...byId.values()];
        };
        let mergedNotes = reconcileNotes(merged.notes, deletedSet);
        let mergedFolders = reconcileFolders(merged.folders, deletedFoldersSet);
        const noteVersionsBeingApplied = new Map(mergedNotes.map((note) => [note.id, localNoteVersion(note)]));
        const folderVersionsBeingApplied = new Map(mergedFolders.map((folder) => [folder.id, localFolderVersion(folder)]));
        await Promise.all([
          ...mergedNotes.map((note) => db.saveNote(note)),
          ...merged.deletedNoteIds.map((id) => db.deleteNote(id)),
          ...deletedBeforeApply.map((id) => db.deleteNote(id)),
          ...merged.deletedFolderIds.map((id) => db.deleteFolder(id)),
          ...deletedFoldersBeforeApply.map((id) => db.deleteFolder(id)),
          ...mergedFolders.map((folder) => db.saveFolder(folder)),
        ]);
        if (!disposed) {
          let deletedAtApply = getDeletedNoteIds();
          let deletedFoldersAtApply = getDeletedFolderIds();
          if (deletedAtApply.some((id) => !deletedSet.has(id))) {
            await deleteCloudNotes(ownerId, deletedAtApply);
            await Promise.all(deletedAtApply.map((id) => db.deleteNote(id)));
            deletedAtApply = getDeletedNoteIds();
          }
          if (deletedFoldersAtApply.some((id) => !deletedFoldersSet.has(id))) {
            await deleteCloudFolders(ownerId, deletedFoldersAtApply);
            await Promise.all(deletedFoldersAtApply.map((id) => db.deleteFolder(id)));
            deletedFoldersAtApply = getDeletedFolderIds();
          }
          const deletedAtApplySet = new Set(deletedAtApply);
          const deletedFoldersAtApplySet = new Set(deletedFoldersAtApply);
          const latestNotes = reconcileNotes(mergedNotes, deletedAtApplySet);
          const latestFolders = reconcileFolders(mergedFolders, deletedFoldersAtApplySet);
          await Promise.all([
            ...latestNotes.filter((note) => noteVersionsBeingApplied.get(note.id) !== localNoteVersion(note)).map((note) => db.saveNote(note)),
            ...latestFolders.filter((folder) => folderVersionsBeingApplied.get(folder.id) !== localFolderVersion(folder)).map((folder) => db.saveFolder(folder)),
          ]);
          applyingCloudSnapshot = true;
          try {
            useAppStore.setState((state) => {
              const safeNotes = new Map(latestNotes.filter((note) => !deletedAtApplySet.has(note.id)).map((note) => [note.id, note]));
              for (const live of state.notes) {
                const snapshot = noteVersionsAtSnapshot.get(live.id);
                if ((snapshot === undefined || localNoteVersion(live) !== snapshot) && !deletedAtApplySet.has(live.id)) {
                  const synced = safeNotes.get(live.id);
                  const nextSyncState =
                    synced?.syncState && (!live.syncState || synced.syncState.revision >= live.syncState.revision)
                      ? synced.syncState
                      : live.syncState;
                  safeNotes.set(live.id, nextSyncState ? { ...live, syncState: nextSyncState } : live);
                }
              }
              const safeFolders = new Map(latestFolders.filter((folder) => !deletedFoldersAtApplySet.has(folder.id)).map((folder) => [folder.id, folder]));
              for (const live of state.folders) {
                const snapshot = folderVersionsAtSnapshot.get(live.id);
                if ((snapshot === undefined || localFolderVersion(live) !== snapshot) && !deletedFoldersAtApplySet.has(live.id)) safeFolders.set(live.id, live);
              }
              return { notes: [...safeNotes.values()], folders: [...safeFolders.values()] };
            });
          } finally {
            applyingCloudSnapshot = false;
          }
          clearDeletedNotes(deletedAtApply);
          clearDeletedFolders(deletedFoldersAtApply);
          clearRestoredNotes(restoredAtSyncStart);
        }
        setNoteSaveStatus('synced');
        setNoteSyncError(null);
        if (merged.conflicts.length) {
          setAppZoomNotice(`${merged.conflicts.length} conflicting edit${merged.conflicts.length === 1 ? '' : 's'} saved as copies`);
          window.setTimeout(() => setAppZoomNotice((message) => message?.includes('conflicting edit') ? null : message), 6000);
        }
      } catch (error) {
        console.warn('[bitpad] Cloud sync deferred; local notes are safe:', error);
        const detail = syncErrorMessage(error);
        setNoteSyncError(detail.slice(0, 500));
        setNoteSaveStatus('sync-error');
      } finally {
        cloudSyncing.current = false;
        if (syncRequestedWhileBusy && currentOwnerId && !disposed) {
          syncRequestedWhileBusy = false;
          const nextOwnerId = currentOwnerId;
          setTimeout(() => { void sync(nextOwnerId); }, 0);
        }
      }
    };
    const sync = async (ownerId: string) => {
      if (!navigator.locks) {
        await performSync(ownerId);
        return;
      }
      // IndexedDB is shared by browser tabs, but React state and the existing
      // in-flight flag are tab-local. Serialize whole syncs across tabs.
      await navigator.locks.request(`bitpads-cloud-sync-${ownerId}`, { mode: 'exclusive' }, () => performSync(ownerId));
    };
    const scheduleRealtimeSync = (id: string) => {
      if (realtimeTimer) clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(() => {
        realtimeTimer = null;
        if (currentOwnerId === id && !disposed) void sync(id);
      }, 1000);
    };
    const schedule = (id: string) => {
      if (currentOwnerId !== id) aiSettingsOwnerId = null;
      if (currentOwnerId !== id) {
        if (realtimeChannel) void supabase!.removeChannel(realtimeChannel);
        realtimeChannel = supabase!.channel(`workspace-sync-${id}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'notes', filter: `owner_id=eq.${id}` }, (payload) => {
            if (currentOwnerId !== id) return;
            const row = payload.new as { id?: string; content_hash?: string; revision?: number } | null;
            if (row?.id && row.content_hash) {
              const local = useAppStore.getState().notes.find((n) => n.id === row.id);
              if (local?.syncState?.contentHash === row.content_hash && local.syncState.revision === Number(row.revision ?? local.syncState.revision)) {
                return;
              }
            }
            scheduleRealtimeSync(id);
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'note_deletions', filter: `owner_id=eq.${id}` }, () => {
            if (currentOwnerId === id) scheduleRealtimeSync(id);
          })
          .subscribe((status) => {
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.warn('[bitpad] Realtime sync unavailable; retrying on reconnect or refresh.');
          });
      }
      currentOwnerId = id;
      void sync(id);
    };
    void supabase.auth.getUser().then(({ data }) => { if (data.user) schedule(data.user.id); });
    const { data: auth } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextOwnerId = session?.user.id ?? null;
      if (currentOwnerId !== nextOwnerId) aiSettingsOwnerId = null;
      currentOwnerId = nextOwnerId;
      if (currentOwnerId) void sync(currentOwnerId);
    });
    const handleAiSettingsChange = (event: Event) => {
      const detail = (event as CustomEvent<{ settings: AiSettings; ownerId?: string; source: 'local' | 'cloud' }>).detail;
      if (!detail || detail.source !== 'local' || !detail.ownerId) return;
      if (currentOwnerId && currentOwnerId !== detail.ownerId) return;
      if (aiSettingsTimer) clearTimeout(aiSettingsTimer);
      setAiSettingsSyncStatus(detail.ownerId, 'saving');
      aiSettingsTimer = setTimeout(() => {
        aiSettingsTimer = null;
        void (async () => {
          const { data } = await supabase!.auth.getUser();
          if (data.user?.id !== detail.ownerId) return;
          aiSettingsSaveInFlight = true;
          try {
            await saveAiSettingsToCloud(detail.ownerId!, detail.settings);
            setAiSettingsSyncStatus(detail.ownerId!, 'saved');
          } catch (error) {
            console.warn('[bitpad] AI settings could not be synced:', error);
            setAiSettingsSyncStatus(detail.ownerId!, 'error');
          } finally {
            aiSettingsSaveInFlight = false;
          }
        })();
      }, 700);
    };
    window.addEventListener(AI_SETTINGS_CHANGED_EVENT, handleAiSettingsChange);
    const unsubscribeStore = useAppStore.subscribe((state, previous) => {
      if (!currentOwnerId) return;
      const signature = (s: typeof state) => [
        ...s.notes.map((n) => `${n.id}:${n.updatedAt}`),
        ...s.folders.map((f) => `${f.id}:${f.updatedAt}`),
      ].join('|');
      if (signature(state) === signature(previous)) return;
      if (cloudSyncing.current) {
        if (!applyingCloudSnapshot) syncRequestedWhileBusy = true;
        return;
      }
      if (storeTimer) clearTimeout(storeTimer);
      storeTimer = setTimeout(() => { if (currentOwnerId) void sync(currentOwnerId); }, 900);
    });
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      const { data } = await supabase!.auth.getUser();
      if (data.user) {
        if (!aiSettingsTimer && !aiSettingsSaveInFlight) aiSettingsOwnerId = null;
        schedule(data.user.id);
      }
    };
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const retryTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && currentOwnerId) void sync(currentOwnerId);
    }, 30000);
    return () => {
      disposed = true;
      if (realtimeTimer) clearTimeout(realtimeTimer);
      if (storeTimer) clearTimeout(storeTimer);
      if (aiSettingsTimer) clearTimeout(aiSettingsTimer);
      unsubscribeStore();
      auth.subscription.unsubscribe();
      if (realtimeChannel) void supabase!.removeChannel(realtimeChannel);
      window.removeEventListener(AI_SETTINGS_CHANGED_EVENT, handleAiSettingsChange);
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.clearInterval(retryTimer);
    };
  }, [initialized, setNotes, setFolders]);

  /* ---------- autosave the active note (debounced 500ms) ---------- */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useAppStore.subscribe((state, prev) => {
      const sig = (s?: Note) =>
        s ? `${s.title}|${s.strokes.length}|${s.texts?.length ?? 0}|${s.updatedAt}|${s.paperStyle ?? ''}|${s.pageCount ?? ''}` : '';
      const cur = state.notes.find((x) => x.id === state.activeNoteId);
      const old = prev.notes.find((x) => x.id === prev.activeNoteId);
      if (sig(cur) === sig(old) || !cur) return;
      if (timer) clearTimeout(timer);
      const noteId = cur.id;
      setNoteSaveStatus('saving');
      timer = setTimeout(() => {
        const latest = useAppStore.getState().notes.find((note) => note.id === noteId);
        if (!latest) return;
        void db.saveNote(latest).then(() => {
          setNoteSaveStatus(navigator.onLine ? 'local' : 'offline');
        }).catch((err) => {
          console.error('[bitpad] autosave failed:', err);
          setNoteSaveStatus('save-error');
        });
      }, 500);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);

  /* ---------- navigation ---------- */
  const openNote = async (id: string | null) => {
    const loadSequence = ++noteLoadSequence.current;
    if (!id) {
      if (view === 'canvas') discardUntouchedDraft(activeNoteId);
      setView(previousView);
      setActiveNote(null);
      return;
    }
    if (view !== 'canvas') {
      setPreviousView(view);
    } else if (id !== activeNoteId) {
      discardUntouchedDraft(activeNoteId);
    }
    const local = useAppStore.getState().notes.find((n) => n.id === id);
    setView('canvas');
    setActiveNote(id);
    setActiveFolder(local?.folderId ?? null);

    if (local && local.strokes && local.strokes.length > 0) {
      setStrokes(local.strokes);
      initHistory(local.strokes);
    } else {
      try {
        const full = await db.getNote(id);
        if (loadSequence !== noteLoadSequence.current || useAppStore.getState().activeNoteId !== id) return;
        const loadedStrokes = full?.strokes ?? [];
        if (full) {
          useAppStore.getState().updateNote(id, {
            strokes: loadedStrokes,
            texts: full.texts ?? [],
            paperStyle: full.paperStyle,
            pageCount: full.pageCount,
            attachment: full.attachment,
            pageBackgrounds: full.pageBackgrounds,
            viewport: full.viewport,
          });
        } else {
          setStrokes([]);
        }
        initHistory(loadedStrokes);
      } catch (err) {
        if (loadSequence !== noteLoadSequence.current || useAppStore.getState().activeNoteId !== id) return;
        console.error('[bitpad] failed to load note:', err);
        initHistory([]);
      }
    }
  };

  const openFolder = (id: string | null) => {
    setActiveFolder(id);
    setView('notes');
  };

  const newNote = (folderId: string | null = activeFolderId, paperStyle?: PaperStyle, title?: string) => {
    if (view !== 'canvas') setPreviousView(view);
    const store = useAppStore.getState();
    const id = store.addNote({ title: title ?? 'Untitled Note', folderId, paperStyle });
    const created = useAppStore.getState().notes.find((note) => note.id === id);
    newNoteDrafts.current.set(id, { title: created?.title ?? title ?? 'Untitled Note', paperStyle: created?.paperStyle });
    setActiveNote(id);
    setActiveFolder(folderId);
    setStrokes([]);
    initHistory([]);
    setView('canvas');
  };

  const newFolder = () => {
    const store = useAppStore.getState();
    const n = store.folders.length + 1;
    const id = store.addFolder({ title: `Folder ${n}` });
    openFolder(id);
  };

  const handleNav = (id: 'home' | 'notes' | 'gallery' | 'settings' | 'account') => {
    if (view === 'canvas') discardUntouchedDraft(activeNoteId);
    if (id === 'home') {
      setActiveNote(null);
      setView('home');
    } else if (id === 'notes') {
      setActiveFolder(null);
      setView('notes');
    } else if (id === 'gallery') {
      setView('gallery');
    } else {
      setActiveNote(null);
      setView(id);
    }
  };

  const exitCanvas = () => {
    const id = activeNoteId;
    discardUntouchedDraft(id);
    setActiveNote(null);
    setView(previousView);
  };

  /* ---------- render ---------- */
  if (initError) {
    return <ErrorScreen title="BitPads failed to start" message={initError} />;
  }

  if (isLoading || !initialized) {
    return (
      <div
        style={{
          display: 'flex',
          height: '100vh',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          background: 'var(--bg)',
          color: 'var(--pixel-yellow)',
        }}
      >
        <div
          style={{
            padding: '10px 18px',
            borderRadius: 12,
            background: 'var(--surface)',
            border: '2px solid var(--border)',
            fontFamily: 'var(--font-pixel)',
            fontSize: 18,
            letterSpacing: 1.5,
          }}
        >
          BITPADS
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading your workspace...</div>
      </div>
    );
  }

  const isCanvas = view === 'canvas' && !!activeNoteId;

  return (
    <ErrorBoundary>
      <div className="app-shell">
        {!isCanvas && <TitleBar onOpenQuickSearch={() => { setQuickQuery(''); setQuickSearchOpen(true); }} />}
        <div className="app-body">
          {!isCanvas && (
            <Sidebar
              folders={folders}
              notes={notes}
              activeNav={view === 'canvas' ? previousView : view}
              activeFolderId={activeFolderId}
              onNav={handleNav}
              onOpenFolder={openFolder}
              onNewFolder={newFolder}
            />
          )}

          <main className="app-main">
            {isCanvas ? (
              <Canvas onBack={exitCanvas} onOpenAccount={() => handleNav('account')} onDeleteNote={deleteNoteWithUndo} saveStatus={noteSaveStatus} syncError={noteSyncError} />
            ) : view === 'gallery' ? (
              <Gallery notes={notes} onSelect={(id) => void openNote(id)} onNewNote={() => newNote(null)} />
            ) : view === 'settings' ? (
              <SettingsPage onOpenAccount={() => handleNav('account')} onOpenNote={(id) => void openNote(id)} appZoom={appZoom} onAppZoomChange={setZoom} />
            ) : view === 'account' ? (
              <AccountPage onBack={() => handleNav('settings')} />
            ) : view === 'notes' ? (
              <NotesList
                notes={notes}
                folders={folders}
                activeFolderId={activeFolderId}
                onNoteSelect={(id) => void openNote(id)}
                onNewNote={(folderId) => newNote(folderId)}
                onOpenFolder={openFolder}
                onDeleteNote={deleteNoteWithUndo}
              />
            ) : (
              <Home
                notes={notes}
                folders={folders}
                onNoteSelect={(id) => void openNote(id)}
                onCreateNote={(paperStyle, title) => newNote(null, paperStyle, title)}
                onOpenAllNotes={() => handleNav('notes')}
              />
            )}
          </main>
        </div>
        {appZoomNotice && (
          <div
            role="status"
            style={{
              position: 'fixed',
              left: '50%',
              bottom: 18,
              transform: 'translateX(-50%)',
              zIndex: 200,
              padding: '7px 14px',
              borderRadius: 10,
              background: 'var(--surface)',
              border: '1px solid var(--border-bright)',
              color: 'var(--text)',
              boxShadow: '0 8px 28px rgba(0,0,0,.35)',
              fontSize: 12,
              fontWeight: 700,
              pointerEvents: 'none',
            }}
          >
            {appZoomNotice}
          </div>
        )}
        {deletedNoteUndos.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="glass-panel no-drag"
            style={{
              position: 'fixed',
              left: '50%',
              bottom: 'calc(18px + var(--safe-area-inset-bottom))',
              transform: 'translateX(-50%)',
              zIndex: 220,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: '8px 10px 8px 16px',
              borderRadius: 12,
              color: 'var(--text)',
              fontSize: 13,
              fontWeight: 700,
              boxShadow: '0 8px 28px rgba(0,0,0,.4)',
            }}
          >
            <span>{deletedNoteUndos.length > 1 ? `${deletedNoteUndos.length} notes deleted` : 'Note deleted'}</span>
            <button className="btn secondary" onClick={undoDeleteNote} style={{ minHeight: 44, padding: '8px 16px' }}>Undo</button>
          </div>
        )}
        {quickSearchOpen && (
          <div
            className="quick-search-backdrop"
            onClick={() => setQuickSearchOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuickSearchOpen(false);
            }}
          >
            <div className="popover-panel quick-search-modal" onClick={(e) => e.stopPropagation()}>
              <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <input
                  autoFocus
                  className="input"
                  type="search"
                  placeholder="Jump to note or folder…"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', fontSize: 14 }}
                />
              </div>
              <div style={{ maxHeight: 340, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                {folders
                  .filter((f) => !quickQuery.trim() || f.title.toLowerCase().includes(quickQuery.trim().toLowerCase()))
                  .slice(0, 6)
                  .map((f) => (
                    <button
                      key={`f-${f.id}`}
                      className="menu-item"
                      onClick={() => {
                        setQuickSearchOpen(false);
                        openFolder(f.id);
                      }}
                    >
                      <span className="badge-pixel gold">Folder</span>
                      <span style={{ flex: 1, textAlign: 'left' }}>{f.title}</span>
                    </button>
                  ))}
                {notes
                  .filter((n) => !quickQuery.trim() || n.title.toLowerCase().includes(quickQuery.trim().toLowerCase()))
                  .slice(0, 12)
                  .map((n) => (
                    <button
                      key={`n-${n.id}`}
                      className="menu-item"
                      onClick={() => {
                        setQuickSearchOpen(false);
                        void openNote(n.id);
                      }}
                    >
                      <span className="badge-pixel">Note</span>
                      <span style={{ flex: 1, textAlign: 'left' }}>{n.title || 'Untitled Note'}</span>
                    </button>
                  ))}
                {notes.filter((n) => !quickQuery.trim() || n.title.toLowerCase().includes(quickQuery.trim().toLowerCase())).length === 0 &&
                  folders.filter((f) => !quickQuery.trim() || f.title.toLowerCase().includes(quickQuery.trim().toLowerCase())).length === 0 && (
                    <div style={{ padding: 18, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                      No matching notes or folders
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <div
      style={{
        display: 'flex',
        height: '100vh',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg)',
        color: 'var(--text)',
        flexDirection: 'column',
        gap: 14,
        padding: 24,
      }}
    >
      <div style={{ fontSize: 20, fontWeight: 800, fontFamily: 'var(--font-pixel)', color: 'var(--pixel-yellow)' }}>
        {title}
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 520, textAlign: 'center', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
        {message}
      </div>
      <button className="btn primary" onClick={() => window.location.reload()} style={{ padding: '10px 20px' }}>
        Reload
      </button>
    </div>
  );
}
