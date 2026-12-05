/* frontend/src/components/Sidebar.tsx — note list + new note */
import { useAppStore } from '@/store/useAppStore';
import type { Note } from '@/types';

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
        width: 260,
        background: '#3A2F4A',
        borderRight: '1px solid #5A4A6A',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      }}
    >
      <div style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 8, borderBottom: '1px solid #5A4A6A' }}>
        <div style={{ fontWeight: 700, letterSpacing: 1.5, color: '#DA70D6' }}>Notes</div>
      </div>

      <button
        onClick={() => {
          const id = onNew({ title: 'Untitled' });
          setActiveNote(id);
        }}
        style={{
          width: '100%',
          padding: 10,
          background: 'transparent',
          border: '1px solid #5A4A6A',
          color: '#F0E6D2',
          textAlign: 'left',
          fontSize: 13,
          cursor: 'pointer',
          transition: 'background 0.15s',
        }}
      >
        + New note
      </button>

      <div style={{ flex: 1, overflowY: 'auto', padding: 6 }}>
        {notes.length === 0 ? (
          <div style={{ padding: 16, fontSize: 12, color: '#B9A8B8', textAlign: 'center' }}>
            No notes yet
          </div>
        ) : (
          notes.map((note) => (
            <div key={note.id} style={{ marginBottom: 4 }}>
              <button
                onClick={() => onSelect(note.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  deleteNote(note.id);
                }}
                style={{
                  width: '100%',
                  padding: 10,
                  background: note.id === activeId ? '#6A3D7A' : 'transparent',
                  border: '1px solid #5A4A6A',
                  color: '#F0E6D2',
                  textAlign: 'left',
                  fontSize: 13,
                  cursor: 'pointer',
                  borderRadius: 4,
                  transition: 'background 0.15s',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  position: 'relative',
                }}
              >
                {note.title || 'Untitled'}
              </button>
            </div>
          ))
        )}
      </div>

      <div style={{ padding: 10, fontSize: 10, color: '#6A5A7A', borderTop: '1px solid #5A4A6A' }}>
        Right-click a note to delete
      </div>
    </aside>
  );
}
