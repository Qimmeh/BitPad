/* frontend/src/components/Toolbar.tsx — top control bar */
import { useAppStore } from '@/store/useAppStore';

export default function Toolbar() {
  const {
    penColor,
    penWidth,
    setPen,
    setErasing,
    isErasing,
    palette,
    clearStrokes,
    notes,
    activeNoteId,
  } = useAppStore();

  return (
    <header
      style={{
        height: 56,
        background: '#3A2F4A',
        borderBottom: '1px solid #5A4A6A',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '0 14px',
        flexShrink: 0,
      }}
    >
      <div style={{ fontWeight: 700, letterSpacing: 2, color: '#DA70D6' }}>BitPad</div>
      <button
        onClick={() => window.location.reload()}
        style={{
          padding: '6px 12px',
          background: '#DA70D6',
          color: '#2A1F2E',
          border: '2px solid #F0E6D2',
          borderRadius: 6,
          fontWeight: 800,
          fontSize: 11,
          cursor: 'pointer',
          boxShadow: '0 4px 0 #6A3D7A',
        }}
      >
        Reload
      </button>
      <div style={{ flex: 1 }}></div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#B9A8B8' }}>
        Color
        <input
          type="color"
          value={penColor}
          onChange={(e) => setPen(e.target.value, penWidth)}
          style={{ width: 24, height: 22, border: '1px solid #5A4A6A', borderRadius: 4, cursor: 'pointer' }}
        />
      </label>

      <div style={{ width: 1, height: 20, background: '#5A4A6A' }} />

      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#B9A8B8' }}>
        Width
        <input
          type="range"
          min="1"
          max="12"
          value={penWidth}
          onChange={(e) => setPen(penColor, Number(e.target.value))}
          style={{ width: 90, accentColor: '#DA70D6' }}
        />
        <span style={{ fontSize: 11, color: '#B9A8B8', minWidth: 16 }}>{penWidth}</span>
      </label>

      <div style={{ width: 1, height: 20, background: '#5A4A6A' }} />

      <button
        onClick={() => setErasing(!isErasing)}
        style={{
          padding: '6px 10px',
          borderRadius: 6,
          background: isErasing ? '#6A3D7A' : '#5A4A6A',
          color: isErasing ? '#FFF' : '#B9A8B8',
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        {isErasing ? 'Eraser ON' : 'Eraser'}
      </button>

      <div style={{ width: 1, height: 20, background: '#5A4A6A' }} />

      <button
        onClick={() => clearStrokes()}
        style={{
          padding: '6px 10px',
          borderRadius: 6,
          background: '#8B4513',
          color: '#FFF',
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        Clear
      </button>

      <div style={{ width: 1, height: 20, background: '#5A4A6A' }} />

      <button
        onClick={() => {
          const active = notes.find((n) => n.id === activeNoteId);
          const data = new Blob(
            [JSON.stringify({ note: active, strokes: active?.strokes ?? [] }, null, 2)],
            { type: 'application/json' },
          );
          const url = URL.createObjectURL(data);
          const a = document.createElement('a');
          a.href = url;
          a.download = `bitpad-${(active?.title || 'note').replace(/\s+/g, '-')}.json`;
          a.click();
          URL.revokeObjectURL(url);
        }}
        title="Export note JSON"
        style={{
          padding: '6px 10px',
          borderRadius: 6,
          background: '#2F4F4F',
          color: '#F0E6D2',
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        Export
      </button>

      <div style={{ display: 'flex', gap: 4 }}>{palette.map((c) => (
        <button
          key={c}
          onClick={() => setPen(c, penWidth)}
          style={{
            width: 20,
            height: 20,
            borderRadius: 4,
            background: c,
            border: penColor === c ? '2px solid #FFF' : '1px solid #5A4A6A',
          }}
          title={c}
        />
      ))}
      </div>
    </header>
  );
}
