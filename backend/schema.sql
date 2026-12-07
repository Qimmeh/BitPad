# Supabase schema — run once in the Supabase SQL Editor.
# This is the cloud sync layer (iCloud equivalent) for BitPads.

CREATE TABLE IF NOT EXISTS notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL DEFAULT 'Untitled',
  strokes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMP DEFAULT now(),
  created_at TIMESTAMP DEFAULT now()
);

-- Anon RLS policies so the browser/Electron can POST/GET without a session.
-- (For production, replace with authenticated user policies.)
CREATE POLICY "Allow anon insert" ON notes FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon select" ON notes FOR ALL TO anon USING (true);
CREATE POLICY "Allow anon update" ON notes FOR UPDATE TO anon USING (true);

-- Helpful index for sync ordering
CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at DESC);
