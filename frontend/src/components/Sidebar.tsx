/* frontend/src/components/Sidebar.tsx — Notability-style left sidebar (fantasy theme) */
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
        borderRight: '2px solid var(--surface)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        height: '100%',
      }}
    >
      {/* Header: settings gear + BitPad logo */}
      <div style={{ height: 60, background: 'var(--bg)', borderBottom: '2px solid var(--surface)', display: 'flex', alignItems: 'center', paddingLeft: 16, paddingRight: 16 }}>
        <button
          style={{
            width: 32,
            height: 32,
            borderRadius: 6,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            color: 'var(--text-muted)',
            cursor: 'pointer',
            marginRight: 10,
            flexShrink: 0,
          }}
        >
          ⚙️
        </button>
        <div style={{ width: 26, height: 26, background: 'transparent', border: '2px solid var(--pixel-yellow)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, color: 'var(--pixel-yellow)', fontFamily: 'Courier New, monospace' }}>
          B
        </div>
        <div style={{ marginLeft: 10, fontSize: 16, fontWeight: 800, letterSpacing: 1, fontFamily: 'Courier New, monospace' }}>
          BitPad
        </div>
      </div>

      {/* Search */}
      <div style={{ paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16 }}>
        <input type="text" placeholder="Search" style={{ width: '100%', paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, fontSize: 12, fontFamily: 'Courier New, monospace', border: '2px solid var(--border)', borderRadius: 4, background: 'var(--surface)', color: 'var(--text)' }} />
      </div>

      {/* Navigation */}
      <nav style={{ paddingTop: 8, paddingRight: 16, paddingBottom: 8, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {NAV_ITEMS.map((item) => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, borderRadius: 4, color: item.id === activeNav ? 'var(--text)' : 'var(--text-muted)', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'Courier New, monospace', background: item.id === activeNav ? 'var(--surface)' : 'transparent', border: item.id === activeNav ? '2px solid var(--pixel-yellow)' : '2px solid transparent' }} onClick={() => onNavSelect(item.id)}>
            <span style={{ fontSize: 16 }}>{item.icon}</span>
            {item.label}
          </div>
        ))}
      </nav>

      {/* Folders */}
      <div style={{ paddingTop: 16, paddingRight: 16, paddingBottom: 8, paddingLeft: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <div style={{ width: 14, height: 14, background: 'var(--pixel-yellow)', borderRadius: 2 }} />
          <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Folders</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button onClick={() => { const id = onNew({ title: 'New Folder' }); setActiveNote(id); }} style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, border: '2px solid var(--surface)', borderRadius: 4, background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'Courier New, monospace', width: '100%', textAlign: 'left' }}><span style={{ fontSize: 14 }}>+</span> New Folder</button>
        </div>
      </div>

      {/* Notes list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
        {notes.length === 0 ? (
          <div style={{ paddingTop: 24, paddingRight: 16, paddingBottom: 24, paddingLeft: 16, color: 'var(--text-muted)', fontSize: 12, textAlign: 'center', fontFamily: 'Courier New, monospace' }}>No notes yet</div>
        ) : (
          notes.map((note) => (
            <div key={note.id} style={{ marginBottom: 6 }}>
              {editingId === note.id ? (
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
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
                      fontFamily: 'Courier New, monospace',
                      border: '2px solid var(--border-focus)',
                      borderRadius: 4,
                      background: 'var(--surface)',
                      color: 'var(--text)',
                      padding: '2px 6px',
                    }}
                  />
                  <button
                    onClick={commitRename}
                    style={{
                      padding: '2px 8px',
                      border: '2px solid var(--pixel-yellow)',
                      borderRadius: 4,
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
                      padding: '2px 8px',
                      border: '2px solid var(--border)',
                      borderRadius: 4,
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
                    padding: 10,
                    background: note.id === activeId ? 'var(--surface)' : 'transparent',
                    border: note.id === activeId ? '2px solid var(--pixel-yellow)' : '2px solid transparent',
                    color: note.id === activeId ? 'var(--text)' : 'var(--text)',
                    textAlign: 'left',
                    fontSize: 13,
                    fontWeight: 700,
                    fontFamily: 'Courier New, monospace',
                    cursor: 'pointer',
                    borderRadius: 4,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    position: 'relative',
                  }}
                >
                  {note.title || 'Untitled'}
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Footer: New note + delete hint */}
      <div style={{ paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16, borderTop: '2px solid var(--surface)' }}>
        <button onClick={() => { const id = onNew({ title: 'Untitled Note' }); setActiveNote(id); }} style={{ width: '100%', paddingTop: 10, paddingRight: 12, paddingBottom: 10, paddingLeft: 12, background: 'transparent', border: '2px solid var(--pixel-yellow)', borderRadius: 4, color: 'var(--pixel-yellow)', textAlign: 'left', fontSize: 12, fontWeight: 800, fontFamily: 'Courier New, monospace', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 16 }}>+</span> New Note</button>
        <div style={{ marginTop: 8, fontSize: 10, color: 'var(--text-dim)', fontFamily: 'Courier New, monospace' }}>Right-click to delete</div>
      </div>
    </aside>
  );
}
