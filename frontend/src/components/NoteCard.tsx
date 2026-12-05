/* frontend/src/components/NoteCard.tsx — presentational note item (fantasy theme) */
import type { Note } from '@/types';

export default function NoteCard({ note, active, onSelect }: { note: Note; active: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      onClick={() => onSelect(note.id)}
      style={{
        width: '100%',
        padding: 10,
        background: active ? 'var(--accent-dim)' : 'transparent',
        border: '1px solid var(--border)',
        color: 'var(--text)',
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
