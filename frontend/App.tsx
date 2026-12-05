/* frontend/App.tsx — root app: home page + sidebar + canvas workspace */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db, checkApiConnection } from '@/lib/db';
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
        checkApiConnection();
        if (!db.apiConnected) {
          const msg = 'Electron preload bridge (window.api) is not connected. Check DevTools Console for IPC errors.';
          console.error('[bitpad]', msg);
          if (mounted) setApiError(msg);
          if (mounted) { setLoading(false); setInitialized(true); }
          return;
        }
        setLoading(true);
        const records = await db.listNotes();
        if (!mounted) return;
        if (records.length === 0) {
          const id = addNote({ title: 'First Note' });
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

  /* Show init error visibly instead of a blank crash */
  if (initError) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#2A1F2E', color: '#FF4500', flexDirection: 'column', gap: 12, padding: 24 }}>
        <div style={{ fontSize: 24, fontWeight: 800 }}>BitPad failed to start</div>
        <div style={{ fontSize: 14, color: '#B9A8B8', maxWidth: 500, textAlign: 'center' }}>{initError}</div>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 16px',
            background: '#DA70D6',
            color: '#2A1F2E',
            border: '2px solid #F0E6D2',
            borderRadius: 6,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </div>
    );
  }

  /* Show IPC bridge error if window.api is not exposed */
  if (apiError) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#2A1F2E', color: '#FF4500', flexDirection: 'column', gap: 12, padding: 24 }}>
        <div style={{ fontSize: 24, fontWeight: 800 }}>Electron Bridge Not Connected</div>
        <div style={{ fontSize: 14, color: '#B9A8B8', maxWidth: 600, textAlign: 'center', lineHeight: 1.5 }}>
          {apiError}<br />
          <br />
          Common fixes:<br />
          &nbsp;&nbsp;• Rebuild: <code style={{ color: '#DA70D6' }}>npm run build</code> then <code style={{ color: '#DA70D6' }}>npm start</code><br />
          &nbsp;&nbsp;• Confirm <code style={{ color: '#DA70D6' }}>dist/backend/preload.js</code> exists<br />
          &nbsp;&nbsp;• Open DevTools (Ctrl+Shift+I / Cmd+Opt+I) and check Console for IPC errors
        </div>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: '8px 16px',
            background: '#DA70D6',
            color: '#2A1F2E',
            border: '2px solid #F0E6D2',
            borderRadius: 6,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          Reload
        </button>
      </div>
    );
  }

  if (isLoading || !initialized) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#2A1F2E' }}>
        <div style={{ color: '#DA70D6', fontWeight: 600, letterSpacing: 2 }}>BitPad</div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        <Sidebar notes={notes} activeId={activeNoteId ?? ''} onSelect={selectNote} onNew={addNote} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {activeNoteId ? (
            <>
              <Toolbar />
              <Canvas />
            </>
          ) : (
            <Home />
          )}
        </div>
      </div>
    </ErrorBoundary>
  );
}
