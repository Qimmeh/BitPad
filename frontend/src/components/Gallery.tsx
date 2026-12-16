/* A focused visual shelf for notes with actual handwriting or inserted images. */
import { useEffect, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { db } from '@/lib/db';
import Icon from '@/components/Icon';
import { A4 } from '@/types';
import type { Note, NoteImage, Stroke, TextBox } from '@/types';

type GalleryItem = { note: Note; strokes: Stroke[]; images: NoteImage[]; texts: TextBox[] };
const PAGE_PITCH = A4.height + 28;

function isStroke(value: unknown): value is Stroke {
  if (!value || typeof value !== 'object') return false;
  const stroke = value as Partial<Stroke>;
  return typeof stroke.id === 'string' && typeof stroke.color === 'string' &&
    Number.isFinite(stroke.width) && Array.isArray(stroke.points) &&
    stroke.points.some((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y));
}

function isImage(value: unknown): value is NoteImage {
  if (!value || typeof value !== 'object') return false;
  const image = value as Partial<NoteImage>;
  return typeof image.id === 'string' && typeof image.dataUrl === 'string' && image.dataUrl.length > 0 &&
    Number.isFinite(image.x) && Number.isFinite(image.y) &&
    typeof image.width === 'number' && Number.isFinite(image.width) && image.width > 0 &&
    typeof image.height === 'number' && Number.isFinite(image.height) && image.height > 0;
}

function isText(value: unknown): value is TextBox {
  if (!value || typeof value !== 'object') return false;
  const text = value as Partial<TextBox>;
  return typeof text.id === 'string' && typeof text.text === 'string' && text.text.trim().length > 0 &&
    Number.isFinite(text.x) && Number.isFinite(text.y) && Number.isFinite(text.fontSize);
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
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all(notes.map(async (metadataNote) => {
      const cached = useAppStore.getState().notes.find((note) => note.id === metadataNote.id);
      let stored: Note | null = null;
      try {
        stored = await db.getNote(metadataNote.id);
      } catch {
        // A failed note read should not create a fake blank artwork card.
      }

      const base = stored ?? metadataNote;
      const note: Note = {
        ...base,
        ...metadataNote,
        title: cached?.title ?? metadataNote.title ?? base.title,
        updatedAt: cached?.updatedAt ?? metadataNote.updatedAt ?? base.updatedAt,
        strokes: (cached?.strokes?.length ? cached.strokes : stored?.strokes) ?? metadataNote.strokes ?? [],
        images: (cached?.images?.length ? cached.images : stored?.images) ?? metadataNote.images,
        texts: (cached?.texts?.length ? cached.texts : stored?.texts) ?? metadataNote.texts,
        pageBackgrounds: metadataNote.pageBackgrounds?.length
          ? metadataNote.pageBackgrounds
          : cached?.pageBackgrounds?.length ? cached.pageBackgrounds : stored?.pageBackgrounds,
      };
      const strokes = (Array.isArray(note.strokes) ? note.strokes : [])
        .filter(isStroke)
        .map((stroke) => ({
          ...stroke,
          points: stroke.points.filter((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y)),
        }))
        .filter((stroke) => stroke.points.some((point) => point.y >= 0));
      const images = (Array.isArray(note.images) ? note.images : []).filter((image) => isImage(image) && image.y >= 0);
      const texts = (Array.isArray(note.texts) ? note.texts : []).filter((text) => isText(text) && text.y >= 0);
      if (!strokes.length && !images.length && !texts.length) return null;
      return { note, strokes, images, texts };
    })).then((loaded) => {
      if (!cancelled) {
        setItems(loaded.filter((item): item is GalleryItem => item !== null));
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [notes]);

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '28px 36px 48px', background: 'var(--bg)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <h1 style={{ fontFamily: 'var(--font-pixel)', fontSize: 22, letterSpacing: 0.4 }}>
          Drawings
        </h1>
        <span className="badge-pixel">{items.length} {items.length === 1 ? 'drawing' : 'drawings'}</span>
        <div style={{ flex: 1 }} />
        <button className="btn primary" onClick={onNewNote}>
          <Icon name="plus" size={14} /> New Note
        </button>
      </div>
      <p style={{ margin: '0 0 24px', color: 'var(--text-muted)', fontSize: 13 }}>
        Notes with handwriting, text, or images. Empty notes and imported documents stay in All Notes.
      </p>

      {loading ? (
        <div className="card" role="status" style={{ padding: 28, color: 'var(--text-muted)' }}>Loading drawings…</div>
      ) : items.length === 0 ? (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '56px 24px', color: 'var(--text-muted)', textAlign: 'center' }}>
          <Icon name="grid" size={38} color="var(--text-dim)" />
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text)' }}>No drawings yet</div>
          <div style={{ fontSize: 13, maxWidth: 340 }}>
            Add handwriting, text, or an image to a note and it will appear here. Imported PDFs and blank notes remain in All Notes.
          </div>
          <button className="btn primary" onClick={onNewNote}><Icon name="plus" size={14} /> Start a Note</button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: 18 }}>
          {items.map(({ note, strokes, images, texts }) => {
            const visiblePages = [
              ...strokes.flatMap((stroke) => stroke.points.map((point) => Math.floor(point.y / PAGE_PITCH))),
              ...images.map((image) => Math.floor(image.y / PAGE_PITCH)),
              ...texts.map((text) => Math.floor(text.y / PAGE_PITCH)),
            ].filter((page) => page >= 0);
            const previewPage = Math.min(...visiblePages);
            const pageTop = previewPage * PAGE_PITCH;
            const previewBackground = note.pageBackgrounds?.[previewPage];
            const pageImages = images.filter((image) => image.y >= pageTop && image.y < pageTop + A4.height);
            const pageTexts = texts.filter((text) => text.y >= pageTop && text.y < pageTop + A4.height);
            const pageStrokes = strokes.filter((stroke) => stroke.points.some((point) => point.y >= pageTop && point.y < pageTop + A4.height));
            return (
              <button key={note.id} className="card" onClick={() => onSelect(note.id)} style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, textAlign: 'left' }}>
                <div style={{ width: '100%', aspectRatio: `${A4.width} / ${A4.height}`, maxHeight: 200, borderRadius: 9, overflow: 'hidden', border: '1px solid var(--border)', background: '#0d111a' }}>
                  <svg viewBox={`0 0 ${A4.width} ${A4.height}`} width="100%" height="100%" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
                    {!previewBackground && <rect width={A4.width} height={A4.height} fill="#0d111a" />}
                    {previewBackground && <image href={previewBackground} x="0" y="0" width={A4.width} height={A4.height} preserveAspectRatio="xMidYMin slice" />}
                    <defs><clipPath id={`drawing-page-${note.id}`}><rect width={A4.width} height={A4.height} /></clipPath></defs>
                    <g clipPath={`url(#drawing-page-${note.id})`} transform={`translate(0 ${-pageTop})`}>
                      {pageImages.map((image) => <image key={image.id} href={image.dataUrl} x={image.x} y={image.y} width={image.width} height={image.height} preserveAspectRatio="none" />)}
                      {pageStrokes.map((stroke) => stroke.points.length === 1 ? (
                        <circle key={stroke.id} cx={stroke.points[0].x} cy={stroke.points[0].y} r={Math.max(stroke.width / 2, 2)} fill={stroke.color} />
                      ) : (
                        <polyline key={stroke.id} points={stroke.points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={stroke.color} strokeWidth={Math.max(stroke.width, 3)} strokeLinecap="round" strokeLinejoin="round" opacity={stroke.width >= 18 ? 0.45 : 1} />
                      ))}
                      {pageTexts.map((text) => <text key={text.id} x={text.x} y={text.y} fill={text.color} fontSize={text.fontSize}>{text.text.slice(0, 120)}</text>)}
                    </g>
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
