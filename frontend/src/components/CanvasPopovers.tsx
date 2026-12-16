/* frontend/src/components/CanvasPopovers.tsx — Share, Three-Dots (⋯), and AI Study Buddy popovers. */
import { useState } from 'react';
import Icon from '@/components/Icon';
import type { Folder, Note, PaperStyle, PaperTheme } from '@/types';

const GEMINI_KEY_STORAGE = 'bitpad.geminiApiKey';

/* ------------------------------------------------------------------ */
/*  Share Popover                                                      */
/* ------------------------------------------------------------------ */

export function SharePopover({
  onExportPng,
  onExportFullPng,
  onExportPdf,
  onExportNote,
  onExportJson,
  onCopySummary,
}: {
  onExportPng: () => void;
  onExportFullPng: () => void;
  onExportPdf: () => void;
  onExportNote: () => void;
  onExportJson: () => void;
  onCopySummary: () => void;
}) {
  return (
    <div
      className="popover-panel no-drag"
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        top: 52,
        right: 12,
        width: 248,
        padding: 10,
        zIndex: 90,
      }}
    >
      <div className="section-header" style={{ padding: '4px 8px', marginBottom: 6 }}>
        Share & Export
      </div>
      <button className="menu-item" onClick={onExportPng}>
        <Icon name="download" size={16} color="var(--cyan)" />
        <span>Export View as PNG</span>
      </button>
      <button className="menu-item" onClick={onExportFullPng}>
        <Icon name="pages" size={16} color="var(--mint)" />
        <span>Export All Pages PNG</span>
      </button>
      <button className="menu-item" onClick={onExportPdf}>
        <Icon name="download" size={16} color="var(--coral)" />
        <span>Export as PDF</span>
      </button>
      <button className="menu-item" onClick={onExportNote}>
        <Icon name="upload" size={16} color="var(--accent)" />
        <span>Export Notability (.note)</span>
      </button>
      <button className="menu-item" onClick={onExportJson}>
        <Icon name="note" size={16} color="var(--pixel-yellow)" />
        <span>Export JSON Backup</span>
      </button>
      <div style={{ height: 1, background: 'var(--border)', margin: '6px 4px' }} />
      <button className="menu-item" onClick={onCopySummary}>
        <Icon name="copy" size={16} color="var(--text-muted)" />
        <span>Copy Note Info</span>
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Three Dots (⋯) More Options & Settings Popover                     */
/* ------------------------------------------------------------------ */

const PAPER_OPTIONS: { id: PaperStyle; label: string }[] = [
  { id: 'blank', label: 'Blank' },
  { id: 'dots', label: 'Dots' },
  { id: 'ruled', label: 'Ruled' },
  { id: 'grid', label: 'Grid' },
];

export function MoreOptionsPopover({
  note,
  folders,
  paperStyle,
  paperTheme,
  scanlines,
  penMode,
  onRename,
  onMoveFolder,
  onChangePaper,
  onChangePaperTheme,
  onToggleScanlines,
  onTogglePenMode,
  onPasteImage,
  onImportNoteFile,
  onExportNote,
  onClearAll,
  onDeleteNote,
}: {
  note: Note;
  folders: Folder[];
  paperStyle: PaperStyle;
  paperTheme: PaperTheme;
  scanlines: boolean;
  penMode: boolean;
  onRename: (title: string) => void;
  onMoveFolder: (folderId: string | null) => void;
  onChangePaper: (style: PaperStyle) => void;
  onChangePaperTheme: (theme: PaperTheme) => void;
  onToggleScanlines: () => void;
  onTogglePenMode: () => void;
  onPasteImage: () => void;
  onImportNoteFile: () => void;
  onExportNote: () => void;
  onClearAll: () => void;
  onDeleteNote: () => void;
}) {
  const [titleDraft, setTitleDraft] = useState(note.title);

  const commitTitle = () => {
    const clean = titleDraft.trim() || 'Untitled Note';
    setTitleDraft(clean);
    if (clean !== note.title) onRename(clean);
  };

  return (
    <div
      className="popover-panel no-drag"
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        top: 52,
        right: 12,
        width: 288,
        padding: 12,
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* Note title */}
      <div>
        <div className="section-header" style={{ marginBottom: 6 }}>
          Note Details
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
            }}
            placeholder="Note title..."
            style={{ flex: 1, padding: '7px 10px', fontSize: 13 }}
          />
          <button
            className="btn secondary"
            onClick={commitTitle}
            style={{ padding: '7px 10px', fontSize: 12 }}
            title="Save title"
          >
            <Icon name="check" size={14} />
          </button>
        </div>
      </div>

      {/* Folder assignment */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 5 }}>
          Folder
        </div>
        <select
          className="input"
          value={note.folderId ?? ''}
          onChange={(e) => onMoveFolder(e.target.value || null)}
          style={{ width: '100%', padding: '7px 10px', fontSize: 13 }}
        >
          <option value="">Unfiled</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
        </select>
      </div>

      {/* Paper pattern */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
          Paper Pattern
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {PAPER_OPTIONS.map((opt) => {
            const active = paperStyle === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => onChangePaper(opt.id)}
                style={{
                  padding: '6px 4px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: active ? 'rgba(168, 85, 247, 0.22)' : 'var(--surface)',
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border)',
                  color: active ? '#e9d5ff' : 'var(--text-muted)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Paper theme */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
          Paper Color
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {([
            { id: 'dark', label: 'Midnight', bg: '#0d111a', fg: '#f1f5f9' },
            { id: 'warm', label: 'Warm', bg: '#f5efe0', fg: '#292524' },
            { id: 'light', label: 'Light', bg: '#f8fafc', fg: '#0f172a' },
          ] as const).map((opt) => {
            const active = paperTheme === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => onChangePaperTheme(opt.id)}
                style={{
                  padding: '6px 4px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: opt.bg,
                  color: opt.fg,
                  border: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ height: 1, background: 'var(--border)' }} />

      {/* Imports, exports & settings */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <button className="menu-item" onClick={onPasteImage}>
          <Icon name="image" size={16} color="var(--mint)" />
          <span>Paste image from clipboard</span>
        </button>
        <button className="menu-item" onClick={onImportNoteFile}>
          <Icon name="upload" size={16} color="var(--cyan)" />
          <span>Import course file (PDF, image, document, .note)</span>
        </button>
        <button className="menu-item" onClick={onExportNote}>
          <Icon name="download" size={16} color="var(--accent)" />
          <span>Export as .note</span>
        </button>
        <button className="menu-item" onClick={onToggleScanlines}>
          <Icon name="gear" size={16} color="var(--pixel-yellow)" />
          <span style={{ flex: 1 }}>CRT Scanlines</span>
          <span className={`badge-pixel ${scanlines ? 'mint' : ''}`}>
            {scanlines ? 'ON' : 'OFF'}
          </span>
        </button>
        <button className="menu-item" onClick={onTogglePenMode} aria-pressed={penMode} title="Stylus draws; fingers scroll and move images; press and hold the canvas to paste from iPad">
          <Icon name="pen" size={16} color={penMode ? 'var(--mint)' : 'var(--text-muted)'} />
          <span style={{ flex: 1 }}>Pen Mode</span>
          <span className={`badge-pixel ${penMode ? 'mint' : ''}`}>
            {penMode ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {/* Paper theme */}
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>
          Paper Color
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
          {([
            { id: 'dark', label: 'Midnight', bg: '#0d111a', fg: '#f1f5f9' },
            { id: 'warm', label: 'Warm', bg: '#f5efe0', fg: '#292524' },
            { id: 'light', label: 'Light', bg: '#f8fafc', fg: '#0f172a' },
          ] as const).map((opt) => {
            const active = paperTheme === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => onChangePaperTheme(opt.id)}
                style={{
                  padding: '6px 4px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  background: opt.bg,
                  color: opt.fg,
                  border: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ height: 1, background: 'var(--border)' }} />

      {/* Destructive actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <button className="menu-item danger" onClick={onClearAll}>
          <Icon name="eraser" size={16} />
          <span>Clear All Strokes</span>
        </button>
        <button className="menu-item danger" onClick={onDeleteNote}>
          <Icon name="trash" size={16} />
          <span>Delete Note</span>
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  AI Study Buddy Popover                                             */
/* ------------------------------------------------------------------ */

export function AiAssistantPopover({
  note,
  pageCount,
  getCanvasDataUrl,
  onClose,
}: {
  note: Note;
  pageCount: number;
  getCanvasDataUrl: () => string | null;
  onClose: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [apiKey, setApiKey] = useState(() => {
    try {
      return window.localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<string | null>(null);

  const saveKey = (val: string) => {
    setApiKey(val);
    try {
      if (val.trim()) window.localStorage.setItem(GEMINI_KEY_STORAGE, val.trim());
      else window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    } catch {
      /* ignore */
    }
  };

  const buildLocalAnalysis = (mode: 'analyze' | 'checklist' | 'custom', customQ?: string) => {
    const strokes = note.strokes;
    const totalPoints = strokes.reduce((acc, s) => acc + s.points.length, 0);
    const colors = Array.from(new Set(strokes.map((s) => s.color)));
    const perPage: number[] = Array.from({ length: pageCount }, () => 0);
    for (const s of strokes) {
      const y = s.points[0]?.y ?? 0;
      const p = Math.min(pageCount - 1, Math.max(0, Math.floor(y / (1123 + 28))));
      perPage[p]++;
    }

    if (mode === 'checklist') {
      const lines = [
        `Study Checklist for "${note.title || 'Untitled Note'}"`,
        `• Review ${pageCount} page(s) (${strokes.length} total ink strokes)`,
        ...perPage.map((cnt, idx) => `• [ ] Page ${idx + 1}: ${cnt === 0 ? 'Blank page — add notes or summary' : `Review ${cnt} strokes & key concepts`}`),
        '• [ ] Highlight main formulas/terms in Gold or Violet',
        '• [ ] Export PNG or .note backup when finished',
      ];
      return lines.join('\n');
    }

    if (mode === 'custom' && customQ) {
      return [
        `Local Note Snapshot ("${note.title}"):`,
        `• Pages: ${pageCount} | Strokes: ${strokes.length} | Ink points: ${totalPoints}`,
        `• Colors used: ${colors.length ? colors.join(', ') : 'None yet'}`,
        '',
        `Question: "${customQ}"`,
        'Tip: Add a free Gemini API key (gear icon above) to let AI visually read your handwritten canvas and answer questions directly from your drawings!',
      ].join('\n');
    }

    return [
      `Note Breakdown — "${note.title || 'Untitled Note'}"`,
      `• Pages: ${pageCount} | Total Strokes: ${strokes.length}`,
      `• Ink Density: ${totalPoints} sampled points across ${colors.length} color(s)`,
      ...perPage.map((cnt, i) => `• Page ${i + 1}: ${cnt} strokes`),
    ].join('\n');
  };

  const runAi = async (userPrompt: string, fallbackMode: 'analyze' | 'checklist' | 'custom') => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      setResponse(buildLocalAnalysis(fallbackMode, userPrompt));
      return;
    }

    setLoading(true);
    setResponse(null);
    try {
      const dataUrl = getCanvasDataUrl();
      const base64 = dataUrl ? dataUrl.split(',')[1] : null;
      const parts: Array<Record<string, unknown>> = [
        {
          text: `You are BitPads Study Buddy. The user is looking at a handwritten/drawn note titled "${note.title}" (${pageCount} pages, ${note.strokes.length} strokes). Answer concisely and helpfully.\n\nUser request: ${userPrompt}`,
        },
      ];
      if (base64) {
        parts.push({
          inline_data: {
            mime_type: 'image/png',
            data: base64,
          },
        });
      }
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(trimmedKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts }] }),
        }
      );
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`API ${res.status}: ${errText.slice(0, 140)}`);
      }
      const json = await res.json();
      const text =
        json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text).filter(Boolean).join('\n') ||
        'No response returned.';
      setResponse(text);
    } catch (err) {
      setResponse(
        `AI request failed (${err instanceof Error ? err.message : String(err)}).\n\n${buildLocalAnalysis(fallbackMode, userPrompt)}`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="popover-panel no-drag"
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        top: 52,
        right: 12,
        width: 332,
        padding: 14,
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: 'rgba(168, 85, 247, 0.2)',
            border: '1px solid rgba(168, 85, 247, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#d8b4fe',
          }}
        >
          <img src="./bitpad-mascot.svg" alt="" aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 7 }} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: 'var(--font-pixel)', fontSize: 12, color: 'var(--text)' }}>
            BitPads AI
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {apiKey.trim() ? 'Gemini Vision Connected' : 'Local Note Analyzer'}
          </div>
        </div>
        <button
          className="icon-btn"
          style={{ width: 28, height: 28 }}
          onClick={() => setShowKeyInput((v) => !v)}
          title="Configure Gemini API Key"
        >
          <Icon name="gear" size={14} />
        </button>
        <button className="icon-btn" style={{ width: 28, height: 28 }} onClick={onClose} title="Close">
          <Icon name="close" size={14} />
        </button>
      </div>

      {showKeyInput && (
        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
            Optional Gemini API Key (saved locally)
          </div>
          <input
            type="password"
            className="input"
            value={apiKey}
            onChange={(e) => saveKey(e.target.value)}
            placeholder="AIza..."
            style={{ width: '100%', padding: '6px 9px', fontSize: 12 }}
          />
        </div>
      )}

      {/* Quick actions */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button
          className="btn secondary"
          style={{ padding: '7px 10px', fontSize: 12 }}
          disabled={loading}
          onClick={() => void runAi('Summarize and analyze what is written or drawn on this note.', 'analyze')}
        >
          <Icon name="sparkles" size={13} /> Analyze Note
        </button>
        <button
          className="btn"
          style={{ padding: '7px 10px', fontSize: 12 }}
          disabled={loading}
          onClick={() => void runAi('Create a short study checklist and review questions based on this note.', 'checklist')}
        >
          <Icon name="check" size={13} /> Study List
        </button>
      </div>

      {/* Prompt bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!prompt.trim() || loading) return;
          void runAi(prompt.trim(), 'custom');
        }}
        style={{ display: 'flex', gap: 6 }}
      >
        <input
          className="input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask about this page..."
          style={{ flex: 1, padding: '8px 10px', fontSize: 13 }}
        />
        <button className="btn primary" type="submit" disabled={loading} style={{ padding: '8px 12px' }}>
          {loading ? '...' : 'Ask'}
        </button>
      </form>

      {/* Output */}
      {response && (
        <div
          style={{
            maxHeight: 200,
            overflowY: 'auto',
            padding: 10,
            borderRadius: 10,
            background: '#0f1523',
            border: '1px solid var(--border)',
            fontSize: 12,
            lineHeight: 1.5,
            color: 'var(--text)',
            whiteSpace: 'pre-wrap',
          }}
        >
          {response}
        </div>
      )}
    </div>
  );
}
