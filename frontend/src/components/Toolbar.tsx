/* frontend/src/components/Toolbar.tsx — Pixel toolbar above canvas (fantasy theme) */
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
  } = useAppStore();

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
      <div style={{ fontWeight: 800, letterSpacing: 1, color: 'var(--pixel-yellow)', fontSize: 13, fontFamily: 'Courier New, monospace' }}>BitPad</div>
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

      {/* Notability import/export buttons */}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button
          onClick={() => {
            // Trigger Notability import via IPC
            // @ts-ignore
            window.api?.notabilityImport?.();
          }}
          title="Import Notability"
          style={ {
            padding: "6px 10px",
            borderRadius: 4,
            background: "transparent",
            color: "#A855F7",
            fontSize: 11,
            fontWeight: 800,
            fontFamily: "Courier New, monospace",
            border: "2px solid #A855F7",
          }}>
          ↺
        </button>
        <button
          onClick={() => {
            // Trigger Notability export via IPC
            // @ts-ignore
            window.api?.notabilityExport?.();
          }}
          title="Export Notability"
          style={ {
            padding: "6px 10px",
            borderRadius: 4,
            background: "transparent",
            color: "#A855F7",
            fontSize: 11,
            fontWeight: 800,
            fontFamily: "Courier New, monospace",
            border: "2px solid #A855F7",
          }}>
          ⤓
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
