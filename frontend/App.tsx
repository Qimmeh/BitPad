/* frontend/App.tsx — Notability-style shell: sidebar + dashboard / notes / canvas.
 *
 * Views: home (dashboard) → allNotes (folder-aware browser) → canvas (A4 page).
 * The sidebar is the folder hierarchy; the notes view is the "All Notes"
 * browser grouped by folder.
 */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/Sidebar';
import Canvas from '@/components/Canvas';
import Home from '@/components/Home';
import Gallery from '@/components/Gallery';
import NotesList from '@/components/NotesList';
import ErrorBoundary from '@/components/ErrorBoundary';
import TitleBar from '@/components/TitleBar';
import Icon from '@/components/Icon';
import type { Folder, Note } from '@/types';

type View = 'home' | 'notes' | 'canvas' | 'gallery';

export default function App() {
  const notes = useAppStore((s) => s.notes);
  const folders = useAppStore((s) => s.folders);
  const activeNoteId = useAppStore((s) => s.activeNoteId);
  const activeFolderId = useAppStore((s) => s.activeFolderId);
  const isLoading = useAppStore((s) => s.isLoading);
  const setNotes = useAppStore((s) => s.setNotes);
  const setFolders = useAppStore((s) => s.setFolders);
  const setActiveNote = useAppStore((s) => s.setActiveNote);
  const setActiveFolder = useAppStore((s) => s.setActiveFolder);
  const setStrokes = useAppStore((s) => s.setStrokes);
  const setLoading = useAppStore((s) => s.setLoading);

  const [initialized, setInitialized] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [view, setView] = useState<View>('home');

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

        const noteList: Note[] = noteRecords.map((r) => ({
          id: r.id,
          title: r.title,
          strokes: [],
          updatedAt: r.updatedAt,
          createdAt: r.updatedAt,
          folderId: r.folderId ?? null,
        }));
        setNotes(noteList);

        /* Restore the first note's strokes so the canvas is warm on first open. */
        const first = noteList[0];
        if (first) {
          const full = await db.getNote(first.id);
          if (full && mounted) {
            setActiveNote(first.id);
            setActiveFolder(first.folderId ?? null);
            useAppStore.getState().setStrokes(full.strokes ?? []);
          }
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
  }, [setFolders, setLoading, setNotes, setActiveFolder, setActiveNote]);

  /* ---------- autosave the active note (debounced 500ms) ---------- */

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useAppStore.subscribe((state, prev) => {
      const sig = (s?: { title: string; strokes: unknown[]; updatedAt: number }) =>
        s ? `${s.title}|${s.strokes.length}|${s.updatedAt}` : '';
      const cur = state.notes.find((x) => x.id === state.activeNoteId);
      const old = prev.notes.find((x) => x.id === prev.activeNoteId);
      if (sig(cur) === sig(old) || !cur) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void db
          .saveNote(cur)
          .then(() => void supabase.pushNotes([cur]))
          .catch((err) => console.error('[bitpad] autosave failed:', err));
      }, 500);
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);

  /* ---------- navigation ---------- */

  const openNote = async (id: string | null) => {
    if (!id) {
      setView('home');
      setActiveNote(null);
      setActiveFolder(null);
      return;
    }
    const local = useAppStore.getState().notes.find((n) => n.id === id);
    setView('canvas');
    setActiveNote(id);
    setActiveFolder(local?.folderId ?? null);
    try {
      const full = await db.getNote(id);
      if (full) setStrokes(full.strokes ?? []);
    } catch (err) {
      console.error('[bitpad] failed to load note:', err);
    }
  };

  const openFolder = (id: string | null) => {
    setActiveFolder(id);
    setView('notes');
  };

  const newNote = (folderId: string | null = activeFolderId) => {
    const store = useAppStore.getState();
    const id = store.addNote({ title: 'Untitled Note', folderId });
    setActiveNote(id);
    setActiveFolder(folderId);
    setStrokes([]);
    setView('canvas');
  };

  const newFolder = () => {
    const store = useAppStore.getState();
    const n = store.folders.length + 1;
    const id = store.addFolder({ title: `New Folder ${n}` });
    openFolder(id);
  };

  const handleNav = (id: 'home' | 'notes' | 'gallery') => {
    if (id === 'home') {
      setActiveNote(null);
      setView('home');
    } else if (id === 'notes') {
      setActiveFolder(null);
      setView('notes');
    } else {
      setView('gallery');
    }
  };

  /* ---------- render ---------- */

  if (initError) {
    return <ErrorScreen title="BitPad failed to start" message={initError} />;
  }

  if (isLoading || !initialized) {
    return (
      <div
        style={{
          display: 'flex',
          height: '100%',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg)',
          color: 'var(--pixel-yellow)',
          fontWeight: 800,
          letterSpacing: 2,
          fontFamily: 'var(--font-pixel)',
        }}
      >
        BitPad
      </div>
    );
  }

  const isCanvas = view === 'canvas' && !!activeNoteId;
  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null;
  const crumb =
    view === 'home'
      ? 'Home'
      : view === 'gallery'
        ? 'Gallery'
        : isCanvas
          ? notes.find((n) => n.id === activeNoteId)?.title || 'Untitled'
          : activeFolder
            ? activeFolder.title
            : 'All Notes';

  return (
    <ErrorBoundary>
      <TitleBar />
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--bg)' }}>
        {/* Sidebar only shows when NOT in focused canvas view */}
        {!isCanvas && (
          <Sidebar
            folders={folders}
            notes={notes}
            activeNav={view}
            activeFolderId={activeFolderId}
            onNav={handleNav}
            onOpenFolder={openFolder}
            onNewFolder={newFolder}
          />
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Top bar */}
          <header
            style={{
              height: 56,
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '0 20px',
              background: 'var(--bg)',
            }}
          >
            {isCanvas || view === 'notes' ? (
              <button
                className="btn"
                onClick={() => setView(isCanvas ? 'notes' : 'home')}
                title="Back"
                style={{ width: 36, height: 36, fontSize: 15, padding: 0 }}
              >
                <Icon name="arrow-left" size={16} />
              </button>
            ) : null}
            <div
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--text-muted)',
                maxWidth: 420,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {crumb}
            </div>
            <div style={{ flex: 1 }} />

            {!isCanvas && (
              <>
                <button className="btn" onClick={newFolder} style={{ padding: '9px 14px', fontSize: 12 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Icon name="folder" size={14} /> New Folder
                  </span>
                </button>
                <button
                  className="btn primary"
                  onClick={() => newNote()}
                  style={{
                    padding: '9px 16px',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    boxShadow: '0 4px 12px rgba(251, 191, 36, 0.35)',
                  }}
                >
                  <Icon name="plus" size={14} /> New Note
                </button>
              </>
            )}
          </header>

          {/* Content */}
          <main style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {isCanvas ? (
              <Canvas />
            ) : view === 'gallery' ? (
              <div style={{ flex: 1, overflowY: 'auto' }}>
                <Gallery notes={notes} onSelect={openNote} />
              </div>
            ) : view === 'notes' ? (
              <NotesList
                notes={notes}
                folders={folders}
                activeFolderId={activeFolderId}
                onNoteSelect={openNote}
                onNewNote={(folderId) => newNote(folderId)}
                onOpenFolder={openFolder}
              />
            ) : (
              <div style={{ flex: 1, overflowY: 'auto' }}>
                <Home notes={notes} onNoteSelect={openNote} onCreateNote={() => newNote(null)} />
              </div>
            )}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <div
      style={{
        display: 'flex',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg)',
        color: 'var(--text)',
        flexDirection: 'column',
        gap: 12,
        padding: 24,
        fontFamily: 'var(--font-pixel)',
      }}
    >
      <div style={{ fontSize: 20, fontWeight: 800 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 560, textAlign: 'center', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
        {message}
      </div>
      <button className="btn primary" onClick={() => window.location.reload()} style={{ padding: '8px 16px' }}>
        Reload
      </button>
    </div>
  );
}
