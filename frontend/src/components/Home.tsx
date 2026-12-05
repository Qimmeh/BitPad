/* frontend/src/components/Home.tsx — Notability-style note grid (All Notes view) */
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Note } from '@/types';

export default function Home({
  notes,
}: {
  notes: Note[];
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
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: '#0a0a0a',
        color: '#e0e0e0',
        overflow: 'hidden',
        fontFamily: 'Courier New, monospace',
      }}
    >
      {/* Header: search + New button */}
      <header
        style={{
          height: 56,
          background: '#0a0a0a',
          borderBottom: '2px solid #1a1a1a',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 20px',
          flexShrink: 0,
        }}
      >
        <div style={{ flex: 1 }}>
          <input
            type="text"
            placeholder="Search notes"
            style={{
              width: '100%',
              padding: '8px 12px',
              fontSize: 13,
              fontFamily: 'Courier New, monospace',
              border: '2px solid #333333',
              borderRadius: 4,
              background: '#141414',
              color: '#e0e0e0',
            }}
          />
        </div>
        <button
          onClick={handleNewNote}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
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
          <span style={{ fontSize: 16 }}>+</span> New Note
        </button>
      </header>

      {/* Main: notes grid */}
      <main
        style={{
          flex: 1,
          padding: 24,
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: 20,
        }}
      >
        {notes.length === 0 ? (
          <div
            style={{
              gridColumn: '1 / -1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              padding: '80px 24px',
              color: '#666666',
            }}
          >
            <div style={{ fontSize: 48 }}>📭</div>
            <div style={{ fontWeight: 800, fontSize: 16, color: '#e0e0e0' }}>No notes yet</div>
            <div style={{ fontSize: 12, color: '#888888', textAlign: 'center', maxWidth: 300 }}>
              Create your first note to start your adventure.
            </div>
          </div>
        ) : (
          notes.map((note: Note) => (
            <NoteCard
              key={note.id}
              note={note}
              onSelect={() => {
                setActiveNote(note.id);
                setStrokes(note.strokes || []);
              }}
            />
          ))
        )}
      </main>
    </div>
  );
}

function NoteCard({
  note,
  onSelect,
}: {
  note: Note;
  onSelect: () => void;
}) {
  return (
    <button
      onClick={onSelect}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 16,
        background: '#141414',
        border: '2px solid #333333',
        borderRadius: 6,
        color: '#e0e0e0',
        cursor: 'pointer',
        transition: 'all 0.15s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = '#ffffff';
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = '#333333';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      {/* Thumbnail placeholder */}
      <div
        style={{
          height: 160,
          background: '#000000',
          border: '1px solid #333333',
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 40,
        }}
      >
        📄
      </div>
      <div
        style={{
          width: 32,
          height: 32,
          background: '#1a1a1a',
          border: '2px solid #ffd23d',
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 800,
          fontSize: 14,
          color: '#ffd23d',
        }}
      >
        {note.title?.charAt(0) || 'N'}
      </div>
      <div
        style={{
          fontWeight: 800,
          fontSize: 15,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {note.title || 'Untitled'}
      </div>
      <div style={{ fontSize: 11, color: '#666666' }}>
        {new Date(note.updatedAt).toLocaleDateString()}
      </div>
    </button>
  );
}
