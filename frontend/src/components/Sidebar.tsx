/* frontend/src/components/Sidebar.tsx — Notability-style left sidebar */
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
  onSelect,
  onNew,
}: {
  notes: Note[];
  activeId: string;
  onSelect: (id: string | null) => void;
  onNew: (note: { title?: string }) => string;
}) {
  const { deleteNote, setActiveNote } = useAppStore();

  return (
    <aside
      style={{
        width: 250,
        background: '#0a0a0a',
        borderRight: '2px solid #1a1a1a',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        height: '100%',
      }}
    >
      {/* Header: BitPad logo */}
      <div style={{ height: 60, background: '#0a0a0a', borderBottom: '2px solid #1a1a1a', display: 'flex', alignItems: 'center', paddingLeft: 16, paddingRight: 16 }}>
        <div style={{ width: 28, height: 28, background: 'transparent', border: '2px solid #ffd23d', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, color: '#ffd23d', fontFamily: 'Courier New, monospace' }}>
          B
        </div>
        <div style={{ marginLeft: 10, fontSize: 16, fontWeight: 800, letterSpacing: 1, fontFamily: 'Courier New, monospace' }}>
          BitPad
        </div>
      </div>

      {/* Search */}
      <div style={{ paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16 }}>
        <input type="text" placeholder="Search" style={{ width: '100%', paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, fontSize: 12, fontFamily: 'Courier New, monospace', border: '2px solid #333333', borderRadius: 4, background: '#141414', color: '#e0e0e0' }} />
      </div>

      {/* Navigation */}
      <nav style={{ paddingTop: 8, paddingRight: 16, paddingBottom: 8, paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {NAV_ITEMS.map((item) => (
          <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, borderRadius: 4, color: item.id === 'notes' ? '#ffffff' : '#888888', cursor: 'pointer', fontSize: 13, fontWeight: 700, fontFamily: 'Courier New, monospace', background: item.id === 'notes' ? '#1a1a1a' : 'transparent', border: item.id === 'notes' ? '2px solid #ffd23d' : '2px solid transparent' }} onClick={() => {} }>
            <span style={{ fontSize: 16 }}>{item.icon}</span>
            {item.label}
          </div>
        ))}
      </nav>

      {/* Folders */}
      <div style={{ paddingTop: 16, paddingRight: 16, paddingBottom: 8, paddingLeft: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
          <div style={{ width: 14, height: 14, background: '#ffd23d', borderRadius: 2 }} />
          <span style={{ fontSize: 11, color: '#888888', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Folders</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <button onClick={() => { const id = onNew({ title: 'New Folder' }); setActiveNote(id); }} style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 8, paddingRight: 12, paddingBottom: 8, paddingLeft: 12, border: '2px solid #1a1a1a', borderRadius: 4, background: 'transparent', color: '#888888', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'Courier New, monospace', width: '100%', textAlign: 'left' }}><span style={{ fontSize: 14 }}>+</span> New Folder</button>
        </div>
      </div>

      {/* Notes list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
        {notes.length === 0 ? (
          <div style={{ paddingTop: 24, paddingRight: 16, paddingBottom: 24, paddingLeft: 16, color: '#666666', fontSize: 12, textAlign: 'center', fontFamily: 'Courier New, monospace' }}>No notes yet</div>
        ) : (
          notes.map((note) => (
            <div key={note.id} style={{ marginBottom: 6 }}>
              <button onClick={() => onSelect(note.id)} onContextMenu={(e) => { e.preventDefault(); deleteNote(note.id); }} style={{ width: '100%', padding: 10, background: note.id === activeId ? '#1a1a1a' : 'transparent', border: note.id === activeId ? '2px solid #ffd23d' : '2px solid transparent', color: note.id === activeId ? '#ffffff' : '#e0e0e0', textAlign: 'left', fontSize: 13, fontWeight: 700, fontFamily: 'Courier New, monospace', cursor: 'pointer', borderRadius: 4, transition: 'all 0.1s', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', position: 'relative' }}>{note.title || 'Untitled'}</button>
            </div>
          ))
        )}
      </div>

      {/* Footer: New note + delete hint */}
      <div style={{ paddingTop: 12, paddingRight: 16, paddingBottom: 12, paddingLeft: 16, borderTop: '2px solid #1a1a1a' }}>
        <button onClick={() => { const id = onNew({ title: 'Untitled Note' }); setActiveNote(id); }} style={{ width: '100%', paddingTop: 10, paddingRight: 12, paddingBottom: 10, paddingLeft: 12, background: 'transparent', border: '2px solid #ffd23d', borderRadius: 4, color: '#ffd23d', textAlign: 'left', fontSize: 12, fontWeight: 800, fontFamily: 'Courier New, monospace', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 16 }}>+</span> New Note</button>
        <div style={{ marginTop: 8, fontSize: 10, color: '#444444', fontFamily: 'Courier New, monospace' }}>Right-click to delete</div>
      </div>
    </aside>
  );
}
