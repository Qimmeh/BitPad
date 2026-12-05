/* frontend/App.tsx — root app: home page + sidebar + canvas workspace */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import Sidebar from '@/components/Sidebar';
import Canvas from '@/components/Canvas';
import Toolbar from '@/components/Toolbar';
import Home from '@/components/Home';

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

  /* Load notes from local-first storage on startup. */
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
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
      const note = await db.getNote(id);
      if (note) setStrokes(note.strokes || []);
    })();
    setActiveNote(id);
  };

  if (isLoading || !initialized) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', background: '#2A1F2E' }}>
        <div style={{ color: '#DA70D6', fontWeight: 600, letterSpacing: 2 }}>BitPad</div>
      </div>
    );
  }

  return (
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
  );
}
