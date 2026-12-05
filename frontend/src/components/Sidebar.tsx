/* frontend/src/components/Sidebar.tsx — Codédex dark sidebar */
import { useState, useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Note } from '@/types';

const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: '🏠' },
  { id: 'notes', label: 'Notes', icon: '📝' },
  { id: 'gallery', label: 'Gallery', icon: '🖼️' },
];

export default function Sidebar({
  notes,
  activeId,
  activeNav,
  onSelect,
  onNew,
  onNavSelect,
}: {
  notes: Note[];
  activeId: string;
  activeNav: string;
  onSelect: (id: string | null) => void;
  onNew: (note: { title?: string }) => string;
  onNavSelect: (id: string) => void;
}) {
  const { deleteNote, setActiveNote, updateNote } = useAppStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const commitRename = useCallback(() => {
    if (editingId === null) return;
    const note = notes.find((n) => n.id === editingId);
    const title = draft.trim() || (note?.title || 'Untitled');
    if (note && title !== note.title) updateNote(editingId, { title });
    setEditingId(null);
    setDraft('');
  }, [draft, editingId, notes, updateNote]);

  const cancelRename = useCallback(() => {
    setEditingId(null);
    setDraft('');
  }, []);

  return (
    <aside
      style={{
        width: 250,
        background: 'var(--bg)',
        borderRight: '2px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        height: '100%',
      }}
    >
      {/* Header: settings icon only (no frame, no name), then empty space */}
      <div
        style={{
          height: 60,
          background: 'var(--bg)',
          display: 'flex',
          alignItems: 'center',
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <button
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: 'transparent',
            border: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 18,
            color: 'var(--text-muted)',
            cursor: 'pointer',
            marginRight: 20,
            flexShrink: 0,
          }}
        >
          ⚙️
        </button>
        {/* empty space where the app name used to be */}
        <div style={{ flex: 1 }} />
      </div>

      {/* Search — no top border gap, touches the header area */}
      <div style={{ paddingTop: 8, paddingRight: 16, paddingBottom: 12, paddingLeft: 16 }}>
        <input
          type="text"
          placeholder="Search"
          style={{
            width: '100%',
            paddingTop: 10,
            paddingRight: 12,
            paddingBottom: 10,
            paddingLeft: 12,
            fontSize: 14,
            fontFamily: 'var(--font-ui)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            background: 'var(--surface)',
            color: 'var(--text)',
          }}
        />
      </div>

      {/* Navigation */}
      <nav
        style={{
          paddingTop: 0,
          paddingRight: 16,
          paddingBottom: 8,
          paddingLeft: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        {NAV_ITEMS.map((item) => (
          <div
            key={item.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              paddingTop: 10,
              paddingRight: 12,
              paddingBottom: 10,
              paddingLeft: 12,
              borderRadius: 10,
              color:
                item.id === activeNav ? 'var(--text)' : 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: 15,
              fontWeight: 700,
              fontFamily: 'var(--font-ui)',
              background:
                item.id === activeNav ? 'var(--surface-lift)' : 'transparent',
              border:
                item.id === activeNav
                  ? '1px solid var(--border-focus)'
                  : '1px solid transparent',
            }}
            onClick={() => onNavSelect(item.id)}
          >
            <span style={{ fontSize: 18 }}>{item.icon}</span>
            {item.label}
          </div>
        ))}
      </nav>

      {/* Folders — "+" sign beside the label, no separate button */}
      <div style={{ paddingTop: 16, paddingRight: 16, paddingBottom: 8, paddingLeft: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
            cursor: 'pointer',
          }}
          onClick={() => {
            const id = onNew({ title: 'New Folder' });
            setActiveNote(id);
          }}
        >
          <span style={{ fontSize: 16 }}>+</span>
          <span style={{
            fontSize: 12,
            color: 'var(--text-muted)',
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: 1,
          }}>
            Folders
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {notes
            .filter((n) => n.title.startsWith('Folder'))
            .map((folder) => (
              <div
                key={folder.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingTop: 8,
                  paddingRight: 12,
                  paddingBottom: 8,
                  paddingLeft: 12,
                  borderRadius: 8,
                  color: 'var(--text-muted)',
                  fontSize: 14,
                  fontFamily: 'var(--font-ui)',
                  cursor: 'pointer',
                  background:
                    activeId === folder.id ? 'var(--surface-lift)' : 'transparent',
                  border:
                    activeId === folder.id
                      ? '1px solid var(--border-focus)'
                      : '1px solid transparent',
                }}
                onClick={() => onSelect(folder.id)}
              >
                <span style={{ fontSize: 16 }}>📁</span>
                {folder.title}
              </div>
            ))}
        </div>
      </div>

      {/* Notes list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
        {notes.length === 0 ? (
          <div
            style={{
              paddingTop: 24,
              paddingRight: 16,
              paddingBottom: 24,
              paddingLeft: 16,
              color: 'var(--text-muted)',
              fontSize: 13,
              textAlign: 'center',
              fontFamily: 'var(--font-ui)',
            }}
          >
            No notes yet
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} style={{ marginBottom: 8 }}>
              {editingId === note.id ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitRename();
                      if (e.key === 'Escape') cancelRename();
                    }}
                    style={{
                      flex: 1,
                      fontSize: 13,
                      fontFamily: 'var(--font-ui)',
                      border: '1px solid var(--border-focus)',
                      borderRadius: 6,
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      padding: '6px 10px',
                    }}
                  />
                  <button
                    onClick={commitRename}
                    style={{
                      padding: '6px 10px',
                      border: '1px solid var(--pixel-yellow)',
                      borderRadius: 6,
                      color: 'var(--pixel-yellow)',
                      background: 'transparent',
                      fontWeight: 800,
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    ✔
                  </button>
                  <button
                    onClick={cancelRename}
                    style={{
                      padding: '6px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: 6,
                      color: 'var(--text-muted)',
                      background: 'transparent',
                      fontWeight: 800,
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    ✖
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => onSelect(note.id)}
                  onDoubleClick={() => {
                    setEditingId(note.id);
                    setDraft(note.title || '');
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    deleteNote(note.id);
                  }}
                  style={{
                    width: '100%',
                    padding: 12,
                    background:
                      note.id === activeId ? 'var(--surface-lift)' : 'transparent',
                    border:
                      note.id === activeId
                        ? '1px solid var(--border-focus)'
                        : '1px solid transparent',
                    color: 'var(--text)',
                    textAlign: 'left',
                    fontSize: 15,
                    fontWeight: 700,
                    fontFamily: 'var(--font-ui)',
                    cursor: 'pointer',
                    borderRadius: 10,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    position: 'relative',
                    animation: 'bounceIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
                  }}
                >
                  {note.title || 'Untitled'}
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Footer: New note */}
      <div style={{ paddingTop: 12, paddingRight: 16, paddingBottom: 16, paddingLeft: 16 }}>
        <button
          onClick={() => {
            const id = onNew({ title: 'Untitled Note' });
            setActiveNote(id);
          }}
          style={{
            width: '100%',
            paddingTop: 10,
            paddingRight: 12,
            paddingBottom: 10,
            paddingLeft: 12,
            background: 'transparent',
            border: '1px solid var(--pixel-yellow)',
            borderRadius: 10,
            color: 'var(--pixel-yellow)',
            textAlign: 'left',
            fontSize: 13,
            fontWeight: 800,
            fontFamily: 'var(--font-pixel)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span style={{ fontSize: 16 }}>+</span> New Note
        </button>
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-ui)' }}>
          Right-click to delete
        </div>
      </div>
    </aside>
  );
}
