/* frontend/src/components/NoteCard.tsx — presentational note item */
import type { Note } from '@/types';

export default function NoteCard({ note, active, onSelect }: { note: Note; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      onClick={() => onSelect(note.id)}
      style={{
        width: '100%',
        padding: 10,
        background: active ? '#6A3D7A' : 'transparent',
        border: '1px solid #5A4A6A',
        color: '#F0E6D2',
        textAlign: 'left',
        fontSize: 13,
        cursor: 'pointer',
        borderRadius: 4,
      }}
    >
      {note.title || 'Untitled'}
    </button>
  );
}
