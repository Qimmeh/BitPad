/* frontend/src/components/NotesList.tsx — All Notes & Folder browser (Codédex style). */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import type { Folder, Note, Stroke } from '@/types';
import { A4 } from '@/types';
import Icon from '@/components/Icon';

const GRID: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))',
  gap: 18,
};

export default function NotesList({
  notes,
  folders,
  activeFolderId,
  onNoteSelect,
  onNewNote,
  onOpenFolder,
  onDeleteNote,
}: {
  notes: Note[];
  folders: Folder[];
  activeFolderId: string | null;
  onNoteSelect: (id: string | null) => void;
  onNewNote: (folderId: string | null) => void;
  onOpenFolder: (id: string | null) => void;
  onDeleteNote: (note: Note) => void;
}) {
  const folder = folders.find((f) => f.id === activeFolderId) ?? null;
  const moveNoteToFolder = useAppStore((s) => s.moveNoteToFolder);

  const [previews, setPreviews] = useState<Record<string, Stroke[]>>({});
  const [previewBackgrounds, setPreviewBackgrounds] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, Stroke[]> = {};
      const backgrounds: Record<string, string> = {};
      const inMemory = useAppStore.getState().notes;
      for (const n of notes) {
        const cached = inMemory.find((x) => x.id === n.id);
        if (cached && cached.strokes.length > 0) {
          next[n.id] = cached.strokes;
          if (cached.pageBackgrounds?.[0]) backgrounds[n.id] = cached.pageBackgrounds[0];
          continue;
        }
        try {
          const full = await db.getNote(n.id);
          next[n.id] = full?.strokes ?? [];
          if (full?.pageBackgrounds?.[0]) backgrounds[n.id] = full.pageBackgrounds[0];
        } catch {
          next[n.id] = [];
        }
      }
      if (!cancelled) { setPreviews(next); setPreviewBackgrounds(backgrounds); }
    })();
    return () => {
      cancelled = true;
    };
  }, [notes]);

  const inFolder = (id: string) => notes.filter((n) => n.folderId === id);
  const allShown = folder ? inFolder(folder.id) : notes;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const shown = normalizedQuery
    ? allShown.filter((note) => note.title.toLocaleLowerCase().includes(normalizedQuery))
    : allShown;
  const unfiled = shown.filter((n) => !n.folderId);
  const shownInFolder = (id: string) => shown.filter((n) => n.folderId === id);

  const section = (
    title: string,
    list: Note[],
    key: string,
    folderId: string | null,
    onHeader?: () => void
  ) => (
    <section key={key} style={{ marginBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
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
          style={{ padding: '6px 12px', fontSize: 12 }}
        >
          <Icon name="plus" size={13} /> Note
        </button>
      </div>
      <div style={GRID}>
        {list.map((note) => (
          <NoteTile
            key={note.id}
            note={note}
            strokes={previews[note.id] ?? note.strokes}
            background={previewBackgrounds[note.id] ?? note.pageBackgrounds?.[0]}
            folders={folders}
            folder={folders.find((f) => f.id === note.folderId) ?? null}
            onOpen={() => onNoteSelect(note.id)}
            onMove={(targetFolderId) => moveNoteToFolder(note.id, targetFolderId)}
            onDelete={() => onDeleteNote(note)}
          />
        ))}
      </div>
    </section>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{ flex: 1, overflowY: 'auto', padding: '28px 36px 48px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
          <h1
            style={{
              fontFamily: 'var(--font-pixel)',
              fontSize: 22,
              letterSpacing: 0.4,
            }}
          >
            {folder ? folder.title : 'All Notes'}
          </h1>
          <span className="badge-pixel">
            {normalizedQuery ? `${shown.length} of ${allShown.length}` : shown.length} {shown.length === 1 ? 'note' : 'notes'}
          </span>
          <div style={{ flex: 1 }} />
          <input
            className="input"
            type="search"
            aria-label="Search note titles"
            placeholder="Search note titles…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            style={{ width: 'clamp(180px, 24vw, 300px)', minHeight: 44, padding: '9px 12px' }}
          />
          {folder && (
            <button
              className="btn"
              onClick={() => onOpenFolder(null)}
              style={{ padding: '7px 12px', fontSize: 12 }}
            >
              Show all folders
            </button>
          )}
          <button className="btn primary" onClick={() => onNewNote(folder?.id ?? null)}>
            <Icon name="plus" size={14} /> New Note
          </button>
        </div>

        {shown.length === 0 ? (
          <div
            className="card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              padding: '56px 24px',
              color: 'var(--text-muted)',
              textAlign: 'center',
            }}
          >
            <Icon name={normalizedQuery ? 'search' : folder ? 'folder' : 'note'} size={38} color="var(--text-dim)" />
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
              {normalizedQuery ? 'No matching notes' : folder ? 'This folder is empty' : 'No notes yet'}
            </div>
            <div style={{ fontSize: 13, maxWidth: 340 }}>
              {normalizedQuery
                ? 'Try a different title or clear your search.'
                : folder
                ? 'Create a note inside this folder to get started.'
                : 'Create your first multi-page A4 canvas with the New Note button.'}
            </div>
            {normalizedQuery ? (
              <button className="btn secondary" onClick={() => setQuery('')}>Clear search</button>
            ) : (
              <button className="btn primary" onClick={() => onNewNote(folder?.id ?? null)}>
                <Icon name="plus" size={14} /> New Note
              </button>
            )}
          </div>
        ) : folder ? (
          <div style={GRID}>
            {shown.map((note) => (
              <NoteTile
                key={note.id}
                note={note}
                strokes={previews[note.id] ?? note.strokes}
                background={previewBackgrounds[note.id] ?? note.pageBackgrounds?.[0]}
                folders={folders}
                folder={folder}
                onOpen={() => onNoteSelect(note.id)}
                onMove={(targetFolderId) => moveNoteToFolder(note.id, targetFolderId)}
                onDelete={() => onDeleteNote(note)}
              />
            ))}
          </div>
        ) : (
          <>
            {unfiled.length > 0 && section('Unfiled', unfiled, 'unfiled', null)}
            {folders
              .filter((f) => shownInFolder(f.id).length > 0)
              .map((f) => section(f.title, shownInFolder(f.id), f.id, f.id, () => onOpenFolder(f.id)))}
          </>
        )}
      </div>
    </div>
  );
}

function NoteTile({
  note,
  strokes,
  background,
  folders,
  folder,
  onOpen,
  onMove,
  onDelete,
}: {
  note: Note;
  strokes: Stroke[];
  background?: string;
  folders: Folder[];
  folder: Folder | null;
  onOpen: () => void;
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="card"
      onClick={onOpen}
      style={{ display: 'flex', flexDirection: 'column', cursor: 'pointer', padding: 12, gap: 10 }}
    >
      {/* Dark A4 thumbnail matching canvas */}
      <div
        style={{
          width: '100%',
          aspectRatio: `${A4.width} / ${A4.height}`,
          maxHeight: 200,
          background: '#0d111a',
          borderRadius: 9,
          overflow: 'hidden',
          border: '1px solid var(--border)',
        }}
      >
        <svg viewBox={`0 0 ${A4.width} ${A4.height}`} width="100%" height="100%" preserveAspectRatio="xMidYMin slice">
          {!background && <rect width={A4.width} height={A4.height} fill="#0d111a" />}
          {background && <image href={background} x="0" y="0" width={A4.width} height={A4.height} preserveAspectRatio="xMidYMin slice" />}
          {strokes.map((s) => {
            if (s.points.length === 0) return null;
            if (s.points.length === 1) {
              return (
                <circle
                  key={s.id}
                  cx={s.points[0].x}
                  cy={s.points[0].y}
                  r={Math.max(s.width / 2, 2)}
                  fill={s.color}
                />
              );
            }
            return (
              <polyline
                key={s.id}
                points={s.points.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={s.color}
                strokeWidth={Math.max(s.width, 3)}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={s.width >= 18 ? 0.45 : 1}
              />
            );
          })}
        </svg>
      </div>

      <div>
        <div className="card-title">{note.title || 'Untitled Note'}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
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
      </div>

      {/* Folder & Delete actions */}
      <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
        <select
          className="input"
          value={note.folderId ?? ''}
          onChange={(e) => onMove(e.target.value || null)}
          style={{ flex: 1, minWidth: 0, fontSize: 12, padding: '5px 8px' }}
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
          onClick={onDelete}
          className="icon-btn"
          style={{
            width: 30,
            height: 30,
            color: 'var(--coral)',
            background: 'rgba(251, 113, 133, 0.1)',
            borderColor: 'rgba(251, 113, 133, 0.25)',
          }}
        >
          <Icon name="trash" size={14} />
        </button>
      </div>
    </div>
  );
}
