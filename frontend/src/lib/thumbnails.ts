/* frontend/src/lib/thumbnails.ts — In-memory preview cache for note cards & gallery. */
import { db } from '@/lib/db';
import { useAppStore } from '@/store/useAppStore';
import type { Note, NoteImage, Stroke, TextBox } from '@/types';

export type NotePreviewData = {
  updatedAt: number;
  strokes: Stroke[];
  background?: string;
  images?: NoteImage[];
  texts?: TextBox[];
};

const previewCache = new Map<string, NotePreviewData>();

export async function loadNotePreview(note: Note): Promise<NotePreviewData> {
  const mem = useAppStore.getState().notes.find((x) => x.id === note.id);
  if (mem && (mem.strokes.length > 0 || (mem.images?.length ?? 0) > 0 || (mem.texts?.length ?? 0) > 0 || mem.pageBackgrounds?.[0])) {
    const entry: NotePreviewData = {
      updatedAt: mem.updatedAt,
      strokes: mem.strokes,
      background: mem.pageBackgrounds?.[0],
      images: mem.images,
      texts: mem.texts,
    };
    previewCache.set(note.id, entry);
    return entry;
  }

  const cached = previewCache.get(note.id);
  if (cached && cached.updatedAt === note.updatedAt) {
    return cached;
  }

  try {
    const full = await db.getNote(note.id);
    const entry: NotePreviewData = {
      updatedAt: note.updatedAt,
      strokes: full?.strokes ?? note.strokes ?? [],
      background: full?.pageBackgrounds?.[0] ?? note.pageBackgrounds?.[0],
      images: full?.images ?? note.images,
      texts: full?.texts ?? note.texts,
    };
    previewCache.set(note.id, entry);
    return entry;
  } catch {
    return { updatedAt: note.updatedAt, strokes: note.strokes ?? [] };
  }
}
