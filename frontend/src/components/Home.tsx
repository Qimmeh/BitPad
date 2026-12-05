/* frontend/src/components/Home.tsx — Notability home dashboard */
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Note } from '@/types';

export default function Home({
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
    onCreateNote?.();
    const id = addNote({ title: 'Untitled Note' });
    void (async () => {
      const note = await db.getNote(id);
      if (note) setStrokes(note.strokes || []);
    })();
    setActiveNote(id);
  };

  const now = new Date();
  const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const quickActions = [
    { label: 'Create a whiteboard', icon: '📋', accent: 'var(--border-focus)' },
    { label: 'Record a lecture', icon: '🎙️', accent: '#DA70D6' },
    { label: 'Import a file', icon: '📥', accent: '#6699FF' },
    { label: 'Find a template', icon: '📄', accent: '#FFD700' },
  ];

  const topics = [
    { title: 'A random variable X follows a Poisson model', subtitle: 'Practice with 20 questions', tag: 'Practice' },
    { title: 'Topic 3_91e86c0fa96e9eff2f096a...', subtitle: 'Practice with 20 questions', tag: 'Practice' },
    { title: 'Past exam paper_Set 4_7fc0d6c3e...', subtitle: 'Practice with 20 questions', tag: 'Practice' },
  ];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--bg)',
        color: 'var(--text)',
        overflow: 'hidden',
        fontFamily: 'Courier New, monospace',
      }}
    >
      {/* Scrollable dashboard body */}
      <main style={{ flex: 1, overflowY: 'auto', padding: '32px 40px' }}>
        {/* Centered date header */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            marginBottom: 32,
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: 'rgba(218, 112, 214, 0.12)',
              border: '1px solid rgba(218, 112, 214, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 26,
            }}
          >
            📓
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: -0.5 }}>{dateStr}</div>
        </div>

        {/* Quick action cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 16,
            marginBottom: 40,
          }}
        >
          {quickActions.map((a) => (
            <button
              key={a.label}
              onClick={handleNewNote}
              style={{
                borderRadius: 12,
                background: 'rgba(255,255,255,0.04)',
                border: `1px solid ${a.accent}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 20,
                color: 'var(--text)',
                cursor: 'pointer',
                transition: 'all 0.15s',
                fontFamily: 'Courier New, monospace',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                e.currentTarget.style.transform = 'translateY(-2px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.04)';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <div style={{ fontSize: 30 }}>{a.icon}</div>
              <div style={{ fontSize: 13, fontWeight: 700, textAlign: 'center', lineHeight: 1.3 }}>{a.label}</div>
            </button>
          ))}
        </div>

        {/* Featured banner */}
        <div
          style={{
            borderRadius: 16,
            background: 'linear-gradient(135deg, rgba(42,31,46,0.9), rgba(218,112,214,0.15))',
            border: '1px solid rgba(218, 112, 214, 0.25)',
            padding: '28px 32px',
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            marginBottom: 40,
          }}
        >
          <div
            style={{
              width: 200,
              height: 140,
              borderRadius: 10,
              background:
                'url("https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=400&q=80") center/cover no-repeat',
              border: '1px solid rgba(255,255,255,0.15)',
              flexShrink: 0,
            }}
          />
          <div>
            <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 6 }}>Your 2026 Inksights</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.4, maxWidth: 300 }}>
              Look back at your year and discover which animal shares your habits.
            </div>
          </div>
          <button
            onClick={handleNewNote}
            style={{
              marginLeft: 'auto',
              padding: '10px 18px',
              borderRadius: 8,
              background: 'var(--pixel-yellow)',
              color: '#000',
              border: 'none',
              fontWeight: 800,
              fontSize: 12,
              cursor: 'pointer',
              fontFamily: 'Courier New, monospace',
            }}
          >
            See your year
          </button>
        </div>

        {/* Up next to learn */}
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.5, fontWeight: 700, marginBottom: 14 }}>
          Up next to learn
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: 16,
            marginBottom: 40,
          }}
        >
          {topics.map((t, i) => (
            <button
              key={t.title}
              onClick={handleNewNote}
              style={{
                borderRadius: 12,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: 16,
                color: 'var(--text)',
                cursor: 'pointer',
                transition: 'all 0.15s',
                fontFamily: 'Courier New, monospace',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--border-focus)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  background: i % 2 === 0 ? 'var(--border-focus)' : '#DA70D6',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  color: '#000',
                  flexShrink: 0,
                }}
              >
                {i % 2 === 0 ? 'P' : 'P'}
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 2 }}>{t.tag}</div>
                <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3 }}>{t.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{t.subtitle}</div>
              </div>
              <div
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 5,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 10,
                  marginLeft: 'auto',
                }}
              >
                📋
              </div>
            </button>
          ))}
        </div>

        {/* Recent notes */}
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1.5, fontWeight: 700, marginBottom: 14 }}>
          Recent notes
        </div>
        {notes.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: '40px 24px',
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ fontSize: 36 }}>📭</div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>No notes yet</div>
            <div style={{ fontSize: 12, textAlign: 'center', maxWidth: 300 }}>
              Create your first note from the cards above or the + New button.
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: 16,
            }}
          >
            {notes.map((note: Note) => (
              <button
                key={note.id}
                onClick={() => onNoteSelect(note.id)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  padding: 16,
                  background: 'var(--surface)',
                  border: '2px solid var(--border)',
                  borderRadius: 6,
                  color: 'var(--text)',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                  fontFamily: 'Courier New, monospace',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-focus)';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div
                  style={{
                    height: 120,
                    borderRadius: 8,
                    background: 'var(--canvas-bg)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 32,
                  }}
                >
                  📄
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
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {new Date(note.updatedAt).toLocaleDateString()}
                </div>
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
