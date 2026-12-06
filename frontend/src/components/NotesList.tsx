/* frontend/src/components/NotesList.tsx — All Notes browser.
 *
 * Two modes:
 *   • activeFolderId === null → every note, grouped by folder (Unfiled first)
 *   • activeFolderId === <id> → just that folder's notes
 * Cards show a live A4 thumbnail of the note's strokes, and can be moved
 * between folders or deleted without opening them.
 */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Folder, Note, Stroke } from '@/types';
import { A4 } from '@/types';
import Icon from '@/components/Icon';

const GRID: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, 240px)',
  gap: 18,
};

export default function NotesList({
  notes,
  folders,
  activeFolderId,
  onNoteSelect,
  onNewNote,
  onOpenFolder,
}: {
  notes: Note[];
  folders: Folder[];
  activeFolderId: string | null;
  onNoteSelect: (id: string | null) => void;
  onNewNote: (folderId: string | null) => void;
  onOpenFolder: (id: string | null) => void;
}) {
  const folder = folders.find((f) => f.id === activeFolderId) ?? null;
  const moveNoteToFolder = useAppStore((s) => s.moveNoteToFolder);
  const deleteNote = useAppStore((s) => s.deleteNote);

  /* Strokes for cards are loaded lazily from storage (only ids in memory). */
  const [previews, setPreviews] = useState<Record<string, Stroke[]>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, Stroke[]> = {};
      const inMemory = useAppStore.getState().notes;
      for (const n of notes) {
        const cached = inMemory.find((x) => x.id === n.id);
        if (cached && cached.strokes.length > 0) {
          next[n.id] = cached.strokes;
          continue;
        }
        try {
          const full = await db.getNote(n.id);
          next[n.id] = full?.strokes ?? [];
        } catch {
          next[n.id] = [];
        }
      }
      if (!cancelled) setPreviews(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [notes]);

  const unfiled = notes.filter((n) => !n.folderId);
  const inFolder = (id: string) => notes.filter((n) => n.folderId === id);
  const shown = folder ? inFolder(folder.id) : notes;

  const section = (
    title: string,
    list: Note[],
    key: string,
    folderId: string | null,
    onHeader?: () => void
  ) => (
    <section key={key} style={{ marginBottom: 36 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <div
          className="section-header"
          style={{ margin: 0, cursor: onHeader ? 'pointer' : 'default' }}
          onClick={onHeader}
        >
          {title} · {list.length}
        </div>
        <div style={{ flex: 1 }} />
        <button
          className="btn"
          onClick={() => onNewNote(folderId)}
          style={{ padding: '5px 10px', fontSize: 10 }}
        >
          + Note
        </button>
      </div>
      <div style={GRID}>
        {list.map((note) => (
          <NoteTile
            key={note.id}
            note={note}
            strokes={previews[note.id] ?? note.strokes}
            folders={folders}
            folder={folders.find((f) => f.id === note.folderId) ?? null}
            onOpen={() => onNoteSelect(note.id)}
            onMove={(folderId) => moveNoteToFolder(note.id, folderId)}
            onDelete={() => {
              if (window.confirm(`Delete "${note.title || 'Untitled'}"?`)) deleteNote(note.id);
            }}
          />
        ))}
      </div>
    </section>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 40px 48px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 24 }}>
          <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.5 }}>
            {folder ? folder.title : 'All Notes'}
          </h1>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {shown.length} {shown.length === 1 ? 'note' : 'notes'}
          </span>
          {folder && (
            <button
              className="btn"
              onClick={() => onOpenFolder(null)}
              style={{ marginLeft: 'auto', padding: '6px 12px', fontSize: 11 }}
            >
              Show all notes
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              padding: '64px 24px',
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ color: 'var(--text-dim)' }}>
              <Icon name={folder ? 'folder' : 'note'} size={40} strokeWidth={1.2} />
            </div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>
              {folder ? 'This folder is empty' : 'No notes yet'}
            </div>
            <div style={{ fontSize: 14, textAlign: 'center', maxWidth: 340 }}>
              {folder
                ? 'Create a note inside this folder to get started.'
                : 'Create your first A4 page with the + New Note button.'}
            </div>
            <button className="btn primary" onClick={() => onNewNote(folder?.id ?? null)} style={{ padding: '9px 16px', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
              <Icon name="plus" size={13} /> New Note
            </button>
          </div>
        ) : folder ? (
          <div style={GRID}>
            {shown.map((note) => (
              <NoteTile
                key={note.id}
                note={note}
                strokes={previews[note.id] ?? note.strokes}
                folders={folders}
                folder={folder}
                onOpen={() => onNoteSelect(note.id)}
                onMove={(folderId) => moveNoteToFolder(note.id, folderId)}
                onDelete={() => {
                  if (window.confirm(`Delete "${note.title || 'Untitled'}"?`)) deleteNote(note.id);
                }}
              />
            ))}
          </div>
        ) : (
          <>
            {unfiled.length > 0 && section('Unfiled', unfiled, 'unfiled', null)}
            {folders
              .filter((f) => inFolder(f.id).length > 0)
              .map((f) =>
                section(f.title, inFolder(f.id), f.id, f.id, () => onOpenFolder(f.id))
              )}
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- card ---------- */

function NoteTile({
  note,
  strokes,
  folders,
  folder,
  onOpen,
  onMove,
  onDelete,
}: {
  note: Note;
  strokes: Stroke[];
  folders: Folder[];
  folder: Folder | null;
  onOpen: () => void;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
}) {
  const [hover, setHover] = useState(false);

  return (
    <div
      className="card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpen();
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{ display: 'flex', flexDirection: 'column', cursor: 'pointer', padding: 10 }}
    >
      {/* A4 thumbnail */}
      <div
        style={{
          width: '100%',
          aspectRatio: `${A4.width} / ${A4.height}`,
          background: '#fff',
          borderRadius: 6,
          overflow: 'hidden',
          border: '1px solid rgba(0,0,0,0.25)',
        }}
      >
        <svg
          viewBox={`0 0 ${A4.width} ${A4.height}`}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
        >
          <rect width={A4.width} height={A4.height} fill="#ffffff" />
          {strokes.map((s) => {
            if (s.points.length === 0) return null;
            if (s.points.length === 1) {
              return (
                <circle
                  key={s.id}
                  cx={s.points[0].x}
                  cy={s.points[0].y}
                  r={Math.max(s.width / 2, 1)}
                  fill={s.color}
                  opacity={s.width >= 20 ? 0.4 : 1}
                />
              );
            }
            return (
              <polyline
                key={s.id}
                points={s.points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={s.width >= 20 ? 0.4 : 1}
              />
            );
          })}
        </svg>
      </div>

      <div className="card-title">{note.title || 'Untitled'}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
        <span className="card-meta" style={{ flex: 1 }}>
          {new Date(note.updatedAt).toLocaleDateString()} · {strokes.length} strokes
        </span>
        {folder && (
          <span
            title={folder.title}
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: folder.color,
              display: 'inline-block',
            }}
          />
        )}
      </div>

      {/* Hover actions: move + delete (never nested inside the card button) */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          marginTop: 8,
          opacity: hover ? 1 : 0,
          pointerEvents: hover ? 'auto' : 'none',
          transition: 'opacity 0.15s',
        }}
      >
        <select
          value={note.folderId ?? ''}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            e.stopPropagation();
            onMove(e.target.value || null);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 11,
            padding: '5px 6px',
            borderRadius: 6,
            background: 'var(--surface-lift)',
            color: 'var(--text)',
            border: '1px solid var(--border)',
            fontFamily: 'var(--font-ui)',
          }}
        >
          <option value="">Unfiled</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
        </select>
        <button
          title="Delete note"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          style={{
            padding: '5px 9px',
            borderRadius: 6,
            color: 'var(--text-dim)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="trash" size={12} />
        </button>
      </div>
    </div>
  );
}
