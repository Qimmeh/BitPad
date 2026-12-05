/// <reference types="vite/client" />
/* frontend/src/lib/supabase.ts — cloud sync layer (iCloud equivalent).
 *
 * Mirrors local notes to Supabase so the same notebook is available across
 * devices. Local writes are authoritative; sync reconciles on app focus and
 * on explicit save.
 */
import type { Note } from '@/types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

function headers() {
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };
}

export const supabase = {
  /** Push every local note to Supabase (upsert by id). */
  async pushNotes(notes: Note[]) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
    for (const note of notes) {
      await fetch(`${SUPABASE_URL}/rest/v1/notes?id=eq.${note.id}`, {
        method: 'PATCH',
        headers: headers(),
        body: JSON.stringify({
          title: note.title,
          strokes: JSON.stringify(note.strokes),
          updated_at: new Date(note.updatedAt).toISOString(),
        }),
      }).catch(() => {
        fetch(`${SUPABASE_URL}/rest/v1/notes`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({
            id: note.id,
            title: note.title,
            strokes: JSON.stringify(note.strokes),
            updated_at: new Date(note.updatedAt).toISOString(),
          }),
        }).catch(() => {});
      });
    }
  },

  /** Pull all notes from Supabase. */
  async pullNotes(): Promise<Note[]> {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return [];
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/notes?select=*&order=updated_at.desc`,
      { headers: headers() },
    );
    if (!res.ok) return [];
    const rows = await res.json();
    return rows.map((r: any) => ({
      id: r.id,
      title: r.title || 'Untitled',
      strokes: typeof r.strokes === 'string' ? JSON.parse(r.strokes) : (r.strokes ?? []),
      updatedAt: new Date(r.updated_at).getTime(),
      createdAt: new Date(r.created_at ?? r.updated_at).getTime(),
    }));
  },
};
