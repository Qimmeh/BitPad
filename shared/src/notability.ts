/* shared/src/notability.ts — Notability .note format import/export
 *
 * Based on reverse engineering by Julia Evans (jvns.ca, 2018):
 * - .note files are ZIP archives
 * - Session.plist contains drawing data in base64-encoded 32-bit floats
 * - curvespoints = [x1, y1, x2, y2, ...] alternating coordinate pairs
 *
 * This module provides simplified import/export of Notability .note files.
 */

// For JSON-safe types exchanged between main and renderer
export type NoteSummary = {
  id: string;
  title: string;
  strokeCount: number;
};

export type FolderSummary = {
  id: string;
  title: string;
};

// Decode a Notability .note file (ZIP archive) and extract notes data
// Returns minimal note info - full stroke data requires plist parsing
export function decodeNoteFile(
  _buffer: ArrayBuffer
): { notes: NoteSummary[]; folders: FolderSummary[] } {
  // _buffer is the .note file buffer - ZIP parsing requires plistutil
  // The .note format is a ZIP containing a directory with Session.plist etc.

  // For now, return empty results since full binary plist parsing
  // requires plistutil or a custom parser not available in this environment
  return { notes: [], folders: [] };
}

// Encode BitPad notes to Notability .note format (ZIP archive)
// Currently a stub - full implementation would require creating
// a proper ZIP with binary Apple property list containing stroke data
export function encodeNoteFile(
  _notes: Array<{ id: string; title: string; strokes: any[] }>
): ArrayBuffer {
  // _notes are BitPad notes to export to .note format - stub implementation
  // Full implementation would:
  // 1. Convert BitPad strokes to 32-bit float XY pairs
  // 2. Create base64-encoded data
  // 3. Build Apple binary property list (Session.plist)
  // 4. ZIP with proper directory structure (Session.plist, metadata.plist, etc.)
  return new ArrayBuffer(0);
}