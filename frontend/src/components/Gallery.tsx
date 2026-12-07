/* frontend/src/components/Gallery.tsx — Codédex-styled stroke gallery. */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import Icon from '@/components/Icon';
import { A4 } from '@/types';
import type { Note, Stroke } from '@/types';

const THUMB_W = 240;
const THUMB_H = 170;
const PAD = 14;

export function renderThumbnail(strokes: Stroke[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL();
  ctx.fillStyle = '#0d111a';
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const s of strokes) {
    for (const p of s.points) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (minX === Infinity) {
    /* Subtle grid placeholder on empty note */
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 24; x < THUMB_W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, THUMB_H);
      ctx.stroke();
    }
    return canvas.toDataURL();
  }

  const width = maxX - minX || 1;
  const height = maxY - minY || 1;
  const scale = Math.min((THUMB_W - 2 * PAD) / width, (THUMB_H - 2 * PAD) / height);
  const dx = (THUMB_W - width * scale) / 2 - minX * scale;
  const dy = (THUMB_H - height * scale) / 2 - minY * scale;

  ctx.save();
  ctx.translate(dx, dy);
  ctx.scale(scale, scale);
  for (const s of strokes) {
    if (s.points.length === 0) continue;
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.globalAlpha = s.width >= 18 ? 0.4 : 1;
    if (s.points.length === 1) {
      ctx.beginPath();
      ctx.arc(s.points[0].x, s.points[0].y, Math.max(2, s.width / 2), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (let i = 1; i < s.points.length; i++) {
      ctx.lineTo(s.points[i].x, s.points[i].y);
    }
    ctx.lineWidth = Math.max(1.5 / scale, s.width);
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
  onNewNote,
}: {
  notes: Note[];
  onSelect: (id: string | null) => void;
  onNewNote: () => void;
}) {
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [strokeCounts, setStrokeCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const nextUrls: Record<string, string> = {};
      const nextCounts: Record<string, number> = {};
      const mem = useAppStore.getState().notes;
      for (const n of notes) {
        const cached = mem.find((x) => x.id === n.id);
        let strokes = cached?.strokes ?? [];
        if (strokes.length === 0) {
          try {
            const full = await db.getNote(n.id);
            strokes = full?.strokes ?? [];
          } catch {
            strokes = [];
          }
        }
        nextUrls[n.id] = renderThumbnail(strokes);
        nextCounts[n.id] = strokes.length;
      }
      if (!cancelled) {
        setPreviews(nextUrls);
        setStrokeCounts(nextCounts);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notes]);

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '28px 36px 48px', background: 'var(--bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
        <h1 style={{ fontFamily: 'var(--font-pixel)', fontSize: 22, letterSpacing: 0.4 }}>
          Gallery
        </h1>
        <span className="badge-pixel">{notes.length} artworks</span>
        <div style={{ flex: 1 }} />
        <button className="btn primary" onClick={onNewNote}>
          <Icon name="plus" size={14} /> New Note
        </button>
      </div>

      {notes.length === 0 ? (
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
          <Icon name="grid" size={38} color="var(--text-dim)" />
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>Gallery is empty</div>
          <div style={{ fontSize: 13, maxWidth: 320 }}>
            Draw on any canvas and your stroke previews will appear here automatically.
          </div>
          <button className="btn primary" onClick={onNewNote}>
            <Icon name="plus" size={14} /> Create First Note
          </button>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))',
            gap: 18,
          }}
        >
          {notes.map((note) => (
            <button
              key={note.id}
              className="card"
              onClick={() => onSelect(note.id)}
              style={{
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                textAlign: 'left',
              }}
            >
              <div
                style={{
                  width: '100%',
                  aspectRatio: `${A4.width} / ${A4.height}`,
                  maxHeight: 168,
                  borderRadius: 9,
                  overflow: 'hidden',
                  border: '1px solid var(--border)',
                  background: '#0d111a',
                }}
              >
                {previews[note.id] && (
                  <img
                    src={previews[note.id]}
                    alt={`${note.title || 'Untitled Note'} preview`}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                )}
              </div>
              <div>
                <div className="card-title">{note.title || 'Untitled Note'}</div>
                <div className="card-meta" style={{ marginTop: 2 }}>
                  {new Date(note.updatedAt).toLocaleDateString()} · {strokeCounts[note.id] ?? note.strokes.length} strokes
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
