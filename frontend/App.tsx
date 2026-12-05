/* frontend/App.tsx — Notability layout: sidebar + main content area */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import Sidebar from '@/components/Sidebar';
import Canvas from '@/components/Canvas';
import Toolbar from '@/components/Toolbar';
import Home from '@/components/Home';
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

  /* Load notes from local-first storage on startup. */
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
  }, [addNote, setActiveNote, setStrokes, setNotes, setLoading, activeNoteId]);

  const selectNote = (id: string | null) => {
    if (!id) return;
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
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#0a0a0a' }}>
        <div style={{ color: '#ffd23d', fontWeight: 800, letterSpacing: 2, fontFamily: 'Courier New, monospace' }}>BitPad</div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: '#0a0a0a' }}>
        <Sidebar notes={notes} activeId={activeNoteId ?? ''} onSelect={selectNote} onNew={addNote} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: '#0a0a0a' }}>
          {activeNoteId ? (
            <>
              <Toolbar />
              <Canvas />
            </>
          ) : (
            <Home notes={notes} />
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#0a0a0a', color: '#e0e0e0', flexDirection: 'column', gap: 12, padding: 24, fontFamily: 'Courier New, monospace' }}>
      <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: 1 }}>{title}</div>
      <div style={{ fontSize: 13, color: '#666666', maxWidth: 560, textAlign: 'center', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{message}</div>
      <button
        onClick={() => window.location.reload()}
        style={{
          padding: '8px 16px',
          background: 'transparent',
          color: '#ffd23d',
          border: '2px solid #ffd23d',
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
