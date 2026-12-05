/* frontend/App.tsx — Notability layout: sidebar + main content area */
import { useCallback, useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import Sidebar from '@/components/Sidebar';
import Canvas from '@/components/Canvas';
import ToolKit from '@/components/ToolKit';
import Home from '@/components/Home';
import Gallery from '@/components/Gallery';
import NotesList from '@/components/NotesList';
import ErrorBoundary from '@/components/ErrorBoundary';

export default function App() {
  const {
    notes,
    activeNoteId,
    isLoading,
    setNotes,
    setActiveNote,
    setStrokes,
    addNote,
    setLoading,
  } = useAppStore();
  const [initialized, setInitialized] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [view, setView] = useState<'home' | 'canvas' | 'gallery' | 'notes'>('home');

  /* Cloud sync (iCloud equivalent): push local notes, pull cloud notes,
   * last-write-wins by updatedAt. No-op unless Supabase env is configured. */
  const syncFromCloud = useCallback(async () => {
    try {
      await supabase.pushNotes(useAppStore.getState().notes);
      const cloud = await supabase.pullNotes();
      const state = useAppStore.getState();
      const localById = new Map(state.notes.map((n) => [n.id, n]));
      const next = [...state.notes];
      let changed = false;
      for (const c of cloud) {
        const local = localById.get(c.id);
        if (!local) {
          next.push(c);
          changed = true;
        } else if (c.updatedAt > local.updatedAt) {
          next[next.findIndex((n) => n.id === c.id)] = c;
          changed = true;
          if (state.activeNoteId === c.id) setStrokes(c.strokes || []);
        }
      }
      if (changed) state.setNotes(next);
    } catch (err) {
      console.error('[bitpad] cloud sync failed:', err);
    }
  }, [setStrokes]);

  /* Load notes from local-first storage on startup. Runs once on mount;
   * selecting/creating a note must NOT re-trigger this effect (that caused
   * a blank-screen flicker on every click). */
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!(window as any).api) {
          const msg = 'Electron preload bridge (window.api) is not connected.';
          console.error('[bitpad]', msg);
          if (mounted) setApiError(msg);
          if (mounted) { setLoading(false); setInitialized(true); }
          return;
        }
        setLoading(true);
        const records = await db.listNotes();
        if (!mounted) return;
        if (records.length === 0) {
          const id = addNote({ title: 'Untitled Note' });
          const note = await db.getNote(id);
          if (note && mounted) setStrokes(note.strokes || []);
          if (mounted) setActiveNote(id);
        } else {
          setNotes(
            records.map((r) => ({
              id: r.id,
              title: r.title,
              strokes: [],
              updatedAt: r.updatedAt,
              createdAt: r.updatedAt,
            })),
          );
          const first = records[0];
          const id = activeNoteId ?? first.id ?? null;
          if (id && mounted) {
            const note = await db.getNote(id);
            if (note && mounted) setStrokes(note.strokes || []);
            if (mounted) setActiveNote(id);
          }
        }
        if (mounted) void syncFromCloud();
      } catch (err) {
        console.error('App init error:', err);
        if (mounted) setInitError(err instanceof Error ? err.message : String(err));
      } finally {
        if (mounted) {
          setLoading(false);
          setInitialized(true);
        }
      }
      return () => {
        mounted = false;
      };
    })();
  }, []);

  /* Debounced local persistence: every change to the active note's title
   * or strokes is written to disk 500ms after the last change. */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useAppStore.subscribe((state, prevState) => {
      const sig = (s: { title: string; strokes: unknown[]; updatedAt: number } | undefined) =>
        s ? `${s.title}|${s.strokes.length}|${s.updatedAt}` : '';
      const cur = state.notes.find((x) => x.id === state.activeNoteId);
      const prev = prevState.notes.find((x) => x.id === prevState.activeNoteId);
      if (sig(cur) !== sig(prev)) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const n = state.notes.find((x) => x.id === state.activeNoteId);
          if (!n) return;
          void db.saveNote(n)
            .then(() => void supabase.pushNotes([n]))
            .catch((err) =>
              console.error('[bitpad] autosave failed:', err)
            );
        }, 500);
      }
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, []);

  /* Sync with the cloud on window focus so the notebook travels across devices. */
  useEffect(() => {
    window.addEventListener('focus', syncFromCloud);
    return () => window.removeEventListener('focus', syncFromCloud);
  }, [syncFromCloud]);

  const selectNote = (id: string | null) => {
    if (!id) {
      setView('home');
      setActiveNote(null);
      return;
    }
    setView('canvas');
    void (async () => {
      try {
        const note = await db.getNote(id);
        if (note) setStrokes(note.strokes || []);
      } catch (err) {
        console.error('Failed to load note:', err);
      }
    })();
    setActiveNote(id);
  };

  if (initError) {
    return <ErrorScreen title="BitPad failed to start" message={initError} />;
  }

  if (apiError) {
    return (
      <ErrorScreen
        title="Electron Bridge Not Connected"
        message={apiError + '\n\nRebuild: npm run build → npm start'}
      />
    );
  }

  if (isLoading || !initialized) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
        <div style={{ color: 'var(--pixel-yellow)', fontWeight: 800, letterSpacing: 2, fontFamily: 'Courier New, monospace' }}>BitPad</div>
      </div>
    );
  }

  const handleNewNote = () => {
    const id = addNote({ title: 'Untitled Note' });
    void (async () => {
      const note = await db.getNote(id);
      if (note) setStrokes(note.strokes || []);
    })();
    setActiveNote(id);
    setView('canvas');
  };

  const handleNav = (id: string) => {
    if (id === 'home') {
      setActiveNote(null);
      setView('home');
    } else if (id === 'notes') {
      setView('notes');
    } else if (id === 'gallery') {
      setView('gallery');
    }
  };

  const isCanvasView = view === 'canvas' && !!activeNoteId;
  const isNotesView = view === 'notes';

  return (
    <ErrorBoundary>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: 'var(--bg)' }}>
        <Sidebar
          notes={notes}
          activeId={activeNoteId ?? ''}
          activeNav={view === 'canvas' || view === 'notes' ? 'notes' : view}
          onSelect={selectNote}
          onNew={addNote}
          onNavSelect={handleNav}
        />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg)' }}>
          {/* Top bar: bell + more + New (Notability style) */}
          <header
            style={{
              height: 56,
              background: 'var(--bg)',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '0 20px',
              flexShrink: 0,
            }}
          >
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: 'var(--text-muted)', cursor: 'pointer' }}>
              🔔
            </div>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'transparent', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: 'var(--text-muted)', cursor: 'pointer' }}>
              ⋮
            </div>
            <div style={{ flex: 1 }}></div>
            {isCanvasView ? (
              <button
                onClick={() => setView('notes')}
                style={{
                  padding: '10px 16px',
                  borderRadius: 10,
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border)',
                  fontWeight: 800,
                  fontSize: 13,
                  fontFamily: 'var(--font-ui)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span style={{ fontSize: 16 }}>📋</span> Notes
              </button>
            ) : null}
            <button
              onClick={handleNewNote}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 18px',
                background: 'var(--pixel-yellow)',
                color: '#000',
                border: 'none',
                borderRadius: 10,
                fontWeight: 800,
                fontSize: 13,
                fontFamily: 'var(--font-pixel)',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(251, 191, 36, 0.4)',
              }}
            >
              <span style={{ fontSize: 16 }}>+</span> New
            </button>
          </header>

          {/* Page content */}
          <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg)' }}>
            {isCanvasView ? (
              <>
                <ToolKit />
                <Canvas />
              </>
            ) : view === 'gallery' ? (
              <Gallery notes={notes} onSelect={selectNote} />
            ) : isNotesView ? (
              <NotesList notes={notes} onNoteSelect={selectNote} onCreateNote={handleNewNote} />
            ) : (
              <Home notes={notes} onNoteSelect={selectNote} onCreateNote={handleNewNote} />
            )}
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', color: 'var(--text)', flexDirection: 'column', gap: 12, padding: 24, fontFamily: 'Courier New, monospace' }}>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 1 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 560, textAlign: 'center', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{message}</div>
      <button
        onClick={() => window.location.reload()}
        style={{
          padding: '8px 16px',
          background: 'transparent',
          color: 'var(--pixel-yellow)',
          border: '2px solid var(--pixel-yellow)',
          borderRadius: 4,
          fontWeight: 800,
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        Reload
      </button>
    </div>
  );
}
