/* frontend/src/components/Gallery.tsx — Gallery view: notes with stroke-rendered thumbnails */
import { useCallback, useEffect, useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import type { Note, Stroke } from '@/types';

const THUMB_W = 160;
const THUMB_H = 120;
const PAD = 10;

/* Render a note's strokes into a small PNG data URL for the gallery card. */
export function renderThumbnail(strokes: Stroke[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL();
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    for (const p of s.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (minX === Infinity) return canvas.toDataURL(); // empty note → black card

  const width = maxX - minX || 1;
  const height = maxY - minY || 1;
  const scale = Math.min((THUMB_W - 2 * PAD) / width, (THUMB_H - 2 * PAD) / height);
  const dx = (THUMB_W - width * scale) / 2 - minX * scale;
  const dy = (THUMB_H - height * scale) / 2 - minY * scale;

  ctx.save();
  ctx.translate(dx, dy);
  ctx.scale(scale, scale);
  for (const s of strokes) {
    if (s.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.strokeStyle = s.color;
    ctx.lineWidth = Math.max(1, s.width * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
  return canvas.toDataURL();
}

export default function Gallery({
  notes,
  onSelect,
}: {
  notes: Note[];
  onSelect: (id: string | null) => void;
}) {
  const { setStrokes, setActiveNote } = useAppStore();
  const thumbs = useRef<Map<string, string>>(new Map());

  const renderThumb = useCallback((note: Note) => {
    const cached = thumbs.current.get(note.id);
    if (cached) return cached;
    const url = renderThumbnail(note.strokes);
    thumbs.current.set(note.id, url);
    return url;
  }, []);

  /* Drop cached thumbnails when a note's strokes change. */
  useEffect(() => {
    for (const note of notes) {
      thumbs.current.set(note.id, renderThumbnail(note.strokes));
    }
  }, [notes]);

  const handleSelect = (note: Note) => {
    setActiveNote(note.id);
    setStrokes(note.strokes || []);
    onSelect(note.id);
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--bg)',
        color: 'var(--text)',
        overflow: 'hidden',
        fontFamily: 'Courier New, monospace',
      }}
    >
      <header
        style={{
          height: 56,
          background: 'var(--bg)',
          borderBottom: '2px solid var(--surface)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '0 20px',
          flexShrink: 0,
        }}
      >
        <div style={{ fontWeight: 800, letterSpacing: 1, fontSize: 16, fontFamily: 'Courier New, monospace' }}>Gallery</div>
        <div style={{ flex: 1 }}></div>
      </header>

      <main
        style={{
          flex: 1,
          padding: 24,
          overflowY: 'auto',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 20,
        }}
      >
        {notes.length === 0 ? (
          <div
            style={{
              gridColumn: '1 / -1',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
              padding: '80px 24px',
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ fontSize: 48 }}>🖼️</div>
            <div style={{ fontWeight: 800, fontSize: 16, color: 'var(--text)' }}>No notes yet</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', maxWidth: 300 }}>
              Draw something to see it appear here.
            </div>
          </div>
        ) : (
          notes.map((note: Note) => (
            <button
              key={note.id}
              onClick={() => handleSelect(note)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: 12,
                background: 'var(--surface)',
                border: '2px solid var(--border)',
                borderRadius: 6,
                color: 'var(--text)',
                cursor: 'pointer',
                transition: 'all 0.15s',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--border-focus)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border)'; }}
            >
              <div
                style={{
                  height: 120,
                  width: '100%',
                  borderRadius: 4,
                  overflow: 'hidden',
                  background: 'var(--canvas-bg)',
                }}
              >
                <img
                  src={renderThumb(note)}
                  alt={`${note.title || 'Untitled'} thumbnail`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 15,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {note.title || 'Untitled'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {new Date(note.updatedAt).toLocaleDateString()}
              </div>
            </button>
          ))
        )}
      </main>
    </div>
  );
}
