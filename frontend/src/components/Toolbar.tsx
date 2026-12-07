/* frontend/src/components/Toolbar.tsx — Pixel toolbar above canvas (fantasy theme) */
import { useCallback, useRef, useState } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { PALETTE } from '@/types';

export default function Toolbar() {
  const {
    penColor,
    penWidth,
    setPen,
    setErasing,
    isErasing,
    clearStrokes,
    addNote,
    setStrokes,
    activeNoteId,
    notes,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleImport = useCallback(async () => {
    const input = fileInputRef.current;
    if (!input) return;
    input.value = '';
    input.click();
  }, []);

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !file.name.toLowerCase().endsWith('.note')) return;
      setImporting(true);
      try {
        const buffer = await file.arrayBuffer();
        const { notes: imported } = await window.api?.notabilityImport?.(buffer);
        for (const note of imported ?? []) {
          addNote({ title: note.title || 'Imported from Notability' });
          setStrokes(note.strokes ?? []);
        }
      } catch (err) {
        console.error('[bitpad] import failed:', err);
      } finally {
        setImporting(false);
      }
    },
    [addNote, setStrokes],
  );

  const handleExport = useCallback(async () => {
    if (!activeNoteId) return;
    const note = notes.find((n) => n.id === activeNoteId);
    if (!note) return;
    setExporting(true);
    try {
      const zip = await window.api?.notabilityExport?.([note]);
      if (!zip || zip.length === 0) return;
      const filename = `${(note.title || 'note').replace(/[^a-z0-9_-]/gi, '_')}.note`;
      await window.api?.notabilitySaveExport?.({ buffer: zip, filename });
    } catch (err) {
      console.error('[bitpad] export failed:', err);
    } finally {
      setExporting(false);
    }
  }, [activeNoteId, notes]);

  return (
    <header
      style={{
        height: 44,
        background: 'var(--surface)',
        borderBottom: '2px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 14px',
        flexShrink: 0,
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".note"
        style={{ display: 'none' }}
        onChange={handleImportFile}
      />
      <div style={{ fontWeight: 800, letterSpacing: 1, color: 'var(--pixel-yellow)', fontSize: 13, fontFamily: 'Courier New, monospace' }}>BitPads</div>
      <div style={{ width: 1, height: 24, background: 'var(--border)' }} />

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
        Pen
        <input
          type="color"
          value={penColor}
          onChange={(e) => setPen(e.target.value, penWidth)}
          style={{ width: 24, height: 22, border: '2px solid var(--border)', borderRadius: 4, cursor: 'pointer', background: 'transparent' }}
        />
      </label>

      <div style={{ width: 1, height: 20, background: 'var(--border)' }} />

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--text-muted)' }}>
        Width
        <input
          type="range"
          min="1"
          max="12"
          value={penWidth}
          onChange={(e) => setPen(penColor, Number(e.target.value))}
          style={{ width: 80, accentColor: 'var(--pixel-yellow)' }}
        />
        <span style={{ fontSize: 11, color: 'var(--text-muted)', minWidth: 16, fontFamily: 'Courier New, monospace' }}>{penWidth}</span>
      </label>

      <div style={{ width: 1, height: 20, background: 'var(--border)' }} />

      <button
        onClick={() => setErasing(!isErasing)}
        style={{
          padding: '6px 10px',
          borderRadius: 4,
          background: isErasing ? 'var(--pixel-yellow)' : 'transparent',
          color: isErasing ? 'var(--bg)' : 'var(--text-muted)',
          fontSize: 11,
          fontWeight: 800,
          fontFamily: 'Courier New, monospace',
          border: isErasing ? '2px solid var(--pixel-yellow)' : '2px solid var(--border)',
        }}
      >
        {isErasing ? 'Eraser' : 'Pen'}
      </button>

      <div style={{ width: 1, height: 20, background: 'var(--border)' }} />

      <button
        onClick={() => clearStrokes()}
        style={{
          padding: '6px 10px',
          borderRadius: 4,
          background: 'transparent',
          color: '#FF4500',
          fontSize: 11,
          fontWeight: 800,
          fontFamily: 'Courier New, monospace',
          border: '2px solid #FF4500',
        }}
      >
        Clear
      </button>

      {/* Notability import/export */}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          onClick={handleImport}
          disabled={importing}
          title="Import Notability .note"
          style={{
            padding: '6px 10px',
            borderRadius: 4,
            background: 'transparent',
            color: importing ? '#6B4A8A' : '#A855F7',
            fontSize: 11,
            fontWeight: 800,
            fontFamily: 'Courier New, monospace',
            border: `2px solid ${importing ? '#6B4A8A' : '#A855F7'}`,
            opacity: importing ? 0.6 : 1,
          }}
        >
          ↺ Import
        </button>
        <button
          onClick={handleExport}
          disabled={exporting || !activeNoteId}
          title="Export to Notability .note"
          style={{
            padding: '6px 10px',
            borderRadius: 4,
            background: 'transparent',
            color: exporting ? '#6B4A8A' : '#A855F7',
            fontSize: 11,
            fontWeight: 800,
            fontFamily: 'Courier New, monospace',
            border: `2px solid ${exporting || !activeNoteId ? '#6B4A8A' : '#A855F7'}`,
            opacity: (exporting || !activeNoteId) ? 0.5 : 1,
          }}
        >
          ⤓ Export
        </button>
      </div>
      <div style={{ flex: 1 }}></div>

      {/* Pixel color swatches (shared Paleto 16-color palette) */}
      <div style={{ display: 'flex', gap: 4 }}>{PALETTE.map((c) => (
        <button
          key={c}
          onClick={() => setPen(c, penWidth)}
          style={{
            width: 20,
            height: 20,
            borderRadius: 4,
            background: c,
            border: penColor === c ? '2px solid var(--border-focus)' : '1px solid var(--border)',
          }}
          title={c}
        />
      ))}
      </div>
    </header>
  );
}
