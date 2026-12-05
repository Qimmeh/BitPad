/* frontend/src/components/Toolbar.tsx — Pixel toolbar above canvas */
import { useAppStore } from '@/store/useAppStore';

const PALETTE = [
  '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff',
  '#ffff00', '#ff00ff', '#00ffff', '#ffa500', '#808080',
];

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
        background: '#141414',
        borderBottom: '2px solid #333333',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 14px',
        flexShrink: 0,
      }}
    >
      <div style={{ fontWeight: 800, letterSpacing: 1, color: '#ffd23d', fontSize: 13, fontFamily: 'Courier New, monospace' }}>BitPad</div>
      <div style={{ width: 1, height: 24, background: '#333333' }} />

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#888888' }}>
        Pen
        <input
          type="color"
          value={penColor}
          onChange={(e) => setPen(e.target.value, penWidth)}
          style={{ width: 24, height: 22, border: '2px solid #333333', borderRadius: 4, cursor: 'pointer', background: 'transparent' }}
        />
      </label>

      <div style={{ width: 1, height: 20, background: '#333333' }} />

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#888888' }}>
        Width
        <input
          type="range"
          min="1"
          max="12"
          value={penWidth}
          onChange={(e) => setPen(penColor, Number(e.target.value))}
          style={{ width: 80, accentColor: '#ffd23d' }}
        />
        <span style={{ fontSize: 11, color: '#888888', minWidth: 16, fontFamily: 'Courier New, monospace' }}>{penWidth}</span>
      </label>

      <div style={{ width: 1, height: 20, background: '#333333' }} />

      <button
        onClick={() => setErasing(!isErasing)}
        style={{
          padding: '6px 10px',
          borderRadius: 4,
          background: isErasing ? '#ffd23d' : 'transparent',
          color: isErasing ? '#000' : '#888888',
          fontSize: 11,
          fontWeight: 800,
          fontFamily: 'Courier New, monospace',
          border: isErasing ? '2px solid #ffd23d' : '2px solid #333333',
        }}
      >
        {isErasing ? 'Eraser' : 'Pen'}
      </button>

      <div style={{ width: 1, height: 20, background: '#333333' }} />

      <button
        onClick={() => clearStrokes()}
        style={{
          padding: '6px 10px',
          borderRadius: 4,
          background: 'transparent',
          color: '#ff4500',
          fontSize: 11,
          fontWeight: 800,
          fontFamily: 'Courier New, monospace',
          border: '2px solid #ff4500',
        }}
      >
        Clear
      </button>

      <div style={{ flex: 1 }}></div>

      {/* Pixel color swatches */}
      <div style={{ display: 'flex', gap: 4 }}>{PALETTE.map((c) => (
        <button
          key={c}
          onClick={() => setPen(c, penWidth)}
          style={{
            width: 20,
            height: 20,
            borderRadius: 4,
            background: c,
            border: penColor === c ? '2px solid #fff' : '1px solid #333333',
          }}
          title={c}
        />
      ))}
      </div>
    </header>
  );
}
