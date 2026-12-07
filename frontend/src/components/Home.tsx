/* frontend/src/components/Home.tsx — Notability home dashboard (Codédex dark theme) */
import { useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import { decodeNoteFile } from '@/lib/notability-import';
import type { Note } from '@/types';

export default function Home({
  notes,
  onNoteSelect,
  onCreateNote,
}: {
  notes: Note[];
  onNoteSelect: (id: string|null) => void;
  onCreateNote?: () => void;
}) {
  const { addNote, setActiveNote, setStrokes } = useAppStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* Creating is owned by App (so the new note opens on the canvas); only
   * fall back to a local create if no handler was passed. */
  const handleNewNote = () => {
    if (onCreateNote) {
      onCreateNote();
      return;
    }
    const id = addNote({ title: 'Untitled Note' });
    void (async () => {
      const note = await db.getNote(id);
      if (note) setStrokes(note.strokes || []);
    })();
    setActiveNote(id);
  };

  const handleImport = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.note')) {
        alert('Please select a .note file (Notability export).');
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const { notes: imported } = decodeNoteFile(buffer);
        if (!imported || imported.length === 0) {
          alert('No notes found in that .note file.');
          return;
        }
        const note = imported[0];
        /* Create the note in memory and persist to disk once, then switch to canvas. */
        const id = addNote({
          title: note.title || file.name.replace(/\.note$/, '') || 'Imported Note',
          folderId: null,
        });
        /* Put the imported strokes into memory immediately so the canvas
         * is warm the moment we switch to it. */
        setStrokes(note.strokes ?? []);
        /* Persist to disk — fire-and-forget, strokes already live in memory. */
        void (async () => {
          try {
            await db.saveNote({
              ...note,
              id,
              title: note.title || file.name.replace(/\.note$/, '') || 'Imported Note',
              folderId: null,
              updatedAt: Date.now(),
              createdAt: Date.now(),
            });
          } catch (err) {
            console.error('[bitpad] failed to persist imported note:', err);
          }
        })();
        /* Switch to the canvas view so the user sees the imported note. */
        if (onNoteSelect) onNoteSelect(id);
      } catch (err) {
        console.error('[bitpad] import failed:', err);
        alert('Import failed: ' + (err instanceof Error ? err.message : String(err)));
      }
    };

  const now = new Date();
  const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const quickActions = [
    { label: 'Create a whiteboard', icon: '📋', accent: 'var(--border-focus)' },
    { label: 'Record a lecture', icon: '🎙️', accent: '#a855f7' },
    { label: 'Import a file', icon: '📥', accent: '#6699FF' },
    { label: 'Find a template', icon: '📄', accent: '#fbbf24' },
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
        fontFamily: 'var(--font-ui)',
      }}
    >
      {/* Scrollable dashboard body */}
      <main style={{ flex: 1, overflowY: 'auto', padding: '32px 40px' }}>
        <input
          ref={fileInputRef}
          type="file"
          accept=".note"
          style={{ display: 'none' }}
          onChange={handleImportFile}
        />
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
              width: 64,
              height: 64,
              borderRadius: 16,
              background: 'rgba(168, 85, 247, 0.12)',
              border: '1px solid rgba(168, 85, 247, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 30,
            }}
          >
            📓
          </div>
          <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.5 }}>{dateStr}</div>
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
          { quickActions.map((a) => (
                  <button
                    key={a.label}
                    className="btn"
                    onClick={a.label === 'Import a file' ? handleImport : handleNewNote}
              style={{
                borderRadius: 14,
                background: 'rgba(255,255,255,0.03)',
                border: `1px solid ${a.accent}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 10,
                padding: 24,
                color: 'var(--text)',
                fontSize: 14,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                e.currentTarget.style.transform = 'translateY(-4px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                e.currentTarget.style.transform = 'translateY(0)';
              }}
            >
              <div style={{ fontSize: 34 }}>{a.icon}</div>
              <div style={{ fontSize: 15, fontWeight: 700, textAlign: 'center', lineHeight: 1.3 }}>{a.label}</div>
            </button>
          ))}
        </div>

        {/* Featured banner */}
        <div
          style={{
            borderRadius: 20,
            background: 'linear-gradient(135deg, rgba(18, 18, 20, 0.9), rgba(168, 85, 247, 0.1))',
            border: '1px solid rgba(168, 85, 247, 0.2)',
            padding: '32px 40px',
            display: 'flex',
            alignItems: 'center',
            gap: 32,
            marginBottom: 40,
          }}
        >
          <div
            style={{
              width: 220,
              height: 150,
              borderRadius: 14,
              background:
                'url("https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=500&q=80") center/cover no-repeat',
              border: '1px solid rgba(255,255,255,0.1)',
              flexShrink: 0,
            }}
          />
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Your 2026 Inksights</div>
            <div style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5, maxWidth: 320 }}>
              Look back at your year and discover which animal shares your habits.
            </div>
          </div>
          <button
            className="btn btn-primary"
            onClick={handleNewNote}
            style={{
              marginLeft: 'auto',
              padding: '12px 22px',
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            See your year
          </button>
        </div>

        {/* Up next to learn */}
        <div className="section-header">Up next to learn</div>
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
              className="btn"
              onClick={handleNewNote}
              style={{
                borderRadius: 12,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: 18,
                color: 'var(--text)',
                fontSize: 14,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--border-focus)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: i % 2 === 0 ? 'var(--border-focus)' : '#a855f7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 14,
                  color: '#000',
                  flexShrink: 0,
                }}
              >
                {i % 2 === 0 ? 'P' : 'P'}
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>{t.tag}</div>
                <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.3 }}>{t.title}</div>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{t.subtitle}</div>
              </div>
              <div
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 12,
                  marginLeft: 'auto',
                }}
              >
                📋
              </div>
            </button>
          ))}
        </div>

        {/* Recent notes */}
        <div className="section-header">Recent notes</div>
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
              Create your first note from the cards above or the + New button.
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
