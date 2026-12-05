/* frontend/src/components/Home.tsx — BitPad home page / dashboard.
 *
 * Pixel retro RPG theme (Paleto 16-color palette). Shows when no note is
 * selected, with welcome messaging, quick actions, and recent notes.
 */
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Note } from '@/types';

export default function Home() {
  const {
    notes,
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
        background: '#2A1F2E',
        color: '#F0E6D2',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <header
        style={{
          height: 72,
          background: '#3A2F4A',
          borderBottom: '2px solid #5A4A6A',
          display: 'flex',
          alignItems: 'center',
          padding: '0 24px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              background: '#DA70D6',
              border: '2px solid #F0E6D2',
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 18,
              color: '#2A1F2E',
              boxShadow: '0 4px 0 #1A121E',
            }}
          >
            B
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 20, letterSpacing: 1 }}>BitPad</div>
            <div style={{ fontSize: 11, color: '#B9A8B8', textTransform: 'uppercase', letterSpacing: 1 }}>
              pixel notes • fantasy RPG
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main
        style={{
          flex: 1,
          padding: 40,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 32,
        }}
      >
        {/* Welcome section */}
        <section
          style={{
            maxWidth: 700,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div
            style={{
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: -1,
              background: 'linear-gradient(135deg, #DA70D6, #FFB6C1)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            Welcome to BitPad
          </div>
          <p style={{ fontSize: 16, color: '#B9A8B8', lineHeight: 1.6, maxWidth: 600 }}>
            Your pixel-art notebook for fantasy adventures. Draw, jot, and organize your notes
            with the Paleto 16-color palette. Everything saves locally first — offline, always.
          </p>

          <div
            style={{
              display: 'flex',
              gap: 12,
              marginTop: 8,
            }}
          >
            <button
              onClick={handleNewNote}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 24px',
                background: '#DA70D6',
                color: '#2A1F2E',
                border: '2px solid #F0E6D2',
                borderRadius: 8,
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
                boxShadow: '0 4px 0 #6A3D7A',
                transition: 'transform 0.1s',
              }}
              onMouseDown={(e) => {
                e.currentTarget.style.transform = 'translateY(2px)';
                e.currentTarget.style.boxShadow = '0 2px 0 #6A3D7A';
              }}
              onMouseUp={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 4px 0 #6A3D7A';
              }}
            >
              <span style={{ fontSize: 18 }}>＋</span> New Note
            </button>
            <button
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '12px 20px',
                background: '#3A2F4A',
                color: '#F0E6D2',
                border: '2px solid #5A4A6A',
                borderRadius: 8,
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                boxShadow: '0 4px 0 #1A121E',
              }}
            >
              <span style={{ fontSize: 16 }}>📖</span> Tour
            </button>
          </div>
        </section>

        {/* Quick actions */}
        <section
          style={{
            width: '100%',
            maxWidth: 700,
          }}
        >
          <h2 style={{ fontSize: 18, fontWeight: 800, color: '#DA70D6', marginBottom: 16 }}>
            Quick Start
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: 16,
            }}
          >
            <QuickActionCard
              title="Draw a sketch"
              desc="Pick a color from the Paleto palette and start drawing on the canvas."
              icon="🎨"
              onClick={handleNewNote}
            />
            <QuickActionCard
              title="Take notes"
              desc="Jot down ideas, quest logs, or story fragments. Everything saves locally."
              icon="📝"
              onClick={handleNewNote}
            />
            <QuickActionCard
              title="Export & share"
              desc="Export your note as JSON or PNG to share with your party."
              icon="📤"
              onClick={handleNewNote}
            />
          </div>
        </section>

        {/* Recent notes */}
        <section
          style={{
            width: '100%',
            maxWidth: 700,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 16,
            }}
          >
            <h2 style={{ fontSize: 18, fontWeight: 800, color: '#DA70D6' }}>Recent Notes</h2>
            {notes.length === 0 && (
              <span style={{ fontSize: 12, color: '#B9A8B8' }}>No notes yet</span>
            )}
          </div>

          {notes.length === 0 ? (
            <EmptyState />
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 16,
              }}
            >
              {notes.map((note: Note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  onSelect={() => {
                    setActiveNote(note.id);
                    setStrokes(note.strokes || []);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer
        style={{
          height: 40,
          background: '#3A2F4A',
          borderTop: '1px solid #5A4A6A',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#6A5A7A',
          fontSize: 11,
        }}
      >
        BitPad • Local-first • Offline always
      </footer>
    </div>
  );
}

/* --- Sub-components --- */

function QuickActionCard({
  title,
  desc,
  icon,
  onClick,
}: {
  title: string;
  desc: string;
  icon: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 20,
        background: '#3A2F4A',
        border: '2px solid #5A4A6A',
        borderRadius: 10,
        color: '#F0E6D2',
        cursor: 'pointer',
        transition: 'all 0.15s',
        boxShadow: '0 4px 0 #1A121E',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = '#DA70D6';
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = '#5A4A6A';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      <div style={{ fontSize: 28 }}>{icon}</div>
      <div style={{ fontWeight: 800, fontSize: 15 }}>{title}</div>
      <div style={{ fontSize: 12, color: '#B9A8B8', lineHeight: 1.4 }}>{desc}</div>
    </button>
  );
}

function EmptyState() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 16,
        padding: '60px 24px',
        color: '#6A5A7A',
      }}
    >
      <div style={{ fontSize: 48 }}>📭</div>
      <div style={{ fontWeight: 700, fontSize: 16, color: '#B9A8B8' }}>No notes yet</div>
      <div style={{ fontSize: 13, textAlign: 'center', maxWidth: 300 }}>
        Create your first note to start your adventure.
      </div>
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
        background: '#3A2F4A',
        border: '2px solid #5A4A6A',
        borderRadius: 10,
        color: '#F0E6D2',
        cursor: 'pointer',
        transition: 'all 0.15s',
        boxShadow: '0 4px 0 #1A121E',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = '#DA70D6';
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = '#5A4A6A';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          background: '#6A3D7A',
          borderRadius: 6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 16,
        }}
      >
        {note.title?.charAt(0) || 'N'}
      </div>
      <div style={{ fontWeight: 800, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {note.title || 'Untitled'}
      </div>
      <div style={{ fontSize: 11, color: '#6A5A7A' }}>
        {new Date(note.updatedAt).toLocaleDateString()}
      </div>
    </button>
  );
}
