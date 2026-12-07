/* frontend/src/components/Home.tsx — Codédex-styled dashboard home. */
import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import { importCourseFile } from '@/lib/course-import';
import { decodeNoteFile } from '@/lib/notability-import';
import Icon from '@/components/Icon';
import type { IconName } from '@/components/Icon';
import { A4 } from '@/types';
import type { Folder, Note, PaperStyle, Stroke } from '@/types';

export default function Home({
  notes,
  folders,
  onNoteSelect,
  onCreateNote,
  onOpenAllNotes,
}: {
  notes: Note[];
  folders: Folder[];
  onNoteSelect: (id: string | null) => void;
  onCreateNote: (paperStyle?: PaperStyle, title?: string) => void;
  onOpenAllNotes: () => void;
}) {
  const addNote = useAppStore((s) => s.addNote);
  const setStrokes = useAppStore((s) => s.setStrokes);
  const initHistory = useAppStore((s) => s.initHistory);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<Record<string, Stroke[]>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<string, Stroke[]> = {};
      const mem = useAppStore.getState().notes;
      for (const n of notes.slice(0, 8)) {
        const cached = mem.find((x) => x.id === n.id);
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

  const handleImport = () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (!file.name.toLowerCase().endsWith('.note')) {
        const { dataUrl, pageBackgrounds } = await importCourseFile(file);
        const title = file.name.replace(/\.[^.]+$/, '') || 'Imported Course File';
        const id = addNote({ title, folderId: null });
        const importedNote: Note = {
          id, title, strokes: [], folderId: null, createdAt: Date.now(), updatedAt: Date.now(),
          pageCount: pageBackgrounds.length, pageBackgrounds,
          attachment: { name: file.name, type: file.type || 'application/octet-stream', dataUrl },
        };
        await db.saveNote(importedNote);
        useAppStore.getState().updateNote(id, { attachment: importedNote.attachment, pageBackgrounds, pageCount: pageBackgrounds.length });
        onNoteSelect(id);
        return;
      }
      const buffer = await file.arrayBuffer();
      const decoded = window.api?.notabilityImport
        ? await window.api.notabilityImport(buffer)
        : decodeNoteFile(buffer);
      const imported = decoded.notes ?? [];
      if (imported.length === 0) {
        alert('No notes found in that .note file.');
        return;
      }
      const note = imported[0];
      const title = note.title || file.name.replace(/\.note$/i, '') || 'Imported Note';
      const id = addNote({ title, folderId: null });
      setStrokes(note.strokes ?? []);
      initHistory(note.strokes ?? []);
      void db.saveNote({
        ...note,
        id,
        title,
        folderId: null,
        updatedAt: Date.now(),
        createdAt: Date.now(),
      });
      onNoteSelect(id);
    } catch (err) {
      console.error('[Home] import failed:', err);
      alert('Import failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };

  const dateStr = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const quickActions: {
    label: string;
    subtitle: string;
    icon: IconName;
    color: string;
    onClick: () => void;
  }[] = [
    {
      label: 'New Blank Note',
      subtitle: 'Clean dark A4 canvas',
      icon: 'pen',
      color: 'var(--pixel-yellow)',
      onClick: () => onCreateNote('blank'),
    },
    {
      label: 'Dot Grid Pad',
      subtitle: 'Ideal for diagrams & math',
      icon: 'grid',
      color: 'var(--accent)',
      onClick: () => onCreateNote('dots'),
    },
    {
      label: 'Import Course File',
      subtitle: 'PDF, images, DOCX, PPTX, spreadsheets, text, or .note',
      icon: 'upload',
      color: 'var(--cyan)',
      onClick: handleImport,
    },
    {
      label: 'Browse Library',
      subtitle: `${notes.length} notes · ${folders.length} folders`,
      icon: 'folder',
      color: 'var(--mint)',
      onClick: onOpenAllNotes,
    },
  ];

  const recentNotes = notes.slice(0, 8);

  return (
    <div style={{ flex: 1, minWidth: 0, width: '100%', overflowY: 'auto', padding: 'clamp(16px, 2vw, 28px) clamp(16px, 2.5vw, 36px) 48px', background: 'var(--bg)' }}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".note,.pdf,image/*,.docx,.pptx,.xlsx,.txt,.rtf,.md,.html,.csv"
        style={{ display: 'none' }}
        onChange={handleImportFile}
      />

      {/* Codédex-style Hero Banner */}
      <div
        className="card"
        style={{
          padding: '26px 28px',
          marginBottom: 28,
          background:
            'radial-gradient(circle at top right, rgba(168, 85, 247, 0.2), transparent 55%), linear-gradient(135deg, #161f33 0%, #1b253b 100%)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="badge-pixel gold">{dateStr}</span>
            <span className="badge-pixel mint">{notes.length} Notes</span>
          </div>
          <h1
            style={{
              fontFamily: 'var(--font-pixel)',
              fontSize: 22,
              letterSpacing: 0.5,
              color: 'var(--text)',
            }}
          >
            Ready to sketch & study?
          </h1>
          <p style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 480 }}>
            Local-first infinite notebook with multi-page A4 ink, vector shapes, and Notability import/export.
          </p>
        </div>

        <button className="btn primary" onClick={() => onCreateNote()} style={{ padding: '12px 20px', fontSize: 13 }}>
          <Icon name="plus" size={15} /> New Notebook
        </button>
      </div>

      {/* Quick Actions */}
      <div className="section-header">Quick Start</div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
          gap: 14,
          marginBottom: 32,
        }}
      >
        {quickActions.map((a) => (
          <button
            key={a.label}
            className="card"
            onClick={a.onClick}
            style={{
              padding: 16,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              textAlign: 'left',
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 11,
                background: 'var(--bg-elevated)',
                border: `1px solid ${a.color}`,
                color: a.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Icon name={a.icon} size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{a.label}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{a.subtitle}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Recent Notes */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-header" style={{ margin: 0 }}>
          Recent Notes
        </div>
        {notes.length > 0 && (
          <button
            onClick={onOpenAllNotes}
            style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4 }}
          >
            View all <Icon name="chevron-right" size={14} />
          </button>
        )}
      </div>

      {recentNotes.length === 0 ? (
        <div
          className="card"
          style={{
            padding: '44px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            textAlign: 'center',
          }}
        >
          <Icon name="note" size={34} color="var(--text-dim)" />
          <div style={{ fontSize: 16, fontWeight: 700 }}>No notes yet</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 320 }}>
            Click “New Notebook” above to open your first multi-page A4 canvas.
          </div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(210px, 100%), 1fr))',
            gap: 16,
          }}
        >
          {recentNotes.map((note) => {
            const strokes = previews[note.id] ?? note.strokes;
            return (
              <button
                key={note.id}
                className="card"
                onClick={() => onNoteSelect(note.id)}
                style={{ padding: 12, minWidth: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <div
                  style={{
                    width: '100%',
                    aspectRatio: `${A4.width} / ${A4.height}`,
                    maxHeight: 150,
                    background: '#0d111a',
                    borderRadius: 9,
                    border: '1px solid var(--border)',
                    overflow: 'hidden',
                  }}
                >
                  <svg viewBox={`0 0 ${A4.width} ${A4.height}`} width="100%" height="100%" preserveAspectRatio="xMidYMin slice">
                    <rect width={A4.width} height={A4.height} fill="#0d111a" />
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
                  <div className="card-meta" style={{ marginTop: 2 }}>
                    {new Date(note.updatedAt).toLocaleDateString()} · {strokes.length} strokes
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
