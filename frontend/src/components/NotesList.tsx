/* frontend/src/components/NotesList.tsx — Full notes list view (from canvas/nav) */
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Note } from '@/types';

export default function NotesList({
  notes,
  onNoteSelect,
  onCreateNote,
}: {
  notes: Note[];
  onNoteSelect: (id: string | null) => void;
  onCreateNote?: () => void;
}) {
  const {
    addNote,
    setActiveNote,
    setStrokes,
  } = useAppStore();

  const handleNewNote = () => {
    const id = addNote({ title: 'Untitled Note' });
    void (async () => {
      const note = await db.getNote(id);
      if (note) setStrokes(note.strokes || []);
    })();
    setActiveNote(id);
    onCreateNote?.();
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--bg)',
        color: 'var(--text)',
        overflow: 'hidden',
        fontFamily: 'var(--font-ui)',
      }}
    >
      <header
        style={{
          height: 56,
          background: 'var(--bg)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 20px',
          flexShrink: 0,
        }}
      >
        <button
          onClick={() => onNoteSelect(null)}
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            background: 'transparent',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            color: 'var(--text-muted)',
            cursor: 'pointer',
          }}
        >
          ←
        </button>
        <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: -0.5 }}>
          Notes
        </div>
        <div style={{ flex: 1 }}></div>
        <button
          className="btn btn-primary"
          onClick={handleNewNote}
          style={{
            padding: '10px 18px',
            borderRadius: 10,
            fontSize: 13,
          }}
        >
          <span style={{ fontSize: 16 }}>+</span> New
        </button>
      </header>

      <main style={{ flex: 1, overflowY: 'auto', padding: '32px 40px' }}>
        {notes.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              padding: '48px 24px',
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ fontSize: 40 }}>📭</div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>No notes yet</div>
            <div style={{ fontSize: 14, textAlign: 'center', maxWidth: 320 }}>
              Create your first note with the + New button.
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: 16,
            }}
          >
            {notes.map((note: Note) => (
              <button
                key={note.id}
                className="card"
                onClick={() => onNoteSelect(note.id)}
                style={{ animationDelay: `${notes.indexOf(note) * 0.08}s` }}
              >
                <div className="card-thumb">📄</div>
                <div className="card-title">{note.title || 'Untitled'}</div>
                <div className="card-meta">{new Date(note.updatedAt).toLocaleDateString()}</div>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
