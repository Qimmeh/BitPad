/* frontend/src/components/ToolKit.tsx — Notability-style glass-morphism tool kit */
import { useAppStore } from '@/store/useAppStore';
import { PALETTE } from '@/types';

type Tool = 'pen' | 'highlighter' | 'eraser' | 'lasso';

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'pen', label: 'Pen', icon: '✒️' },
  { id: 'highlighter', label: 'Highlighter', icon: '🖍️' },
  { id: 'eraser', label: 'Eraser', icon: '🧽' },
  { id: 'lasso', label: 'Lasso', icon: '🔗' },
];

export default function ToolKit() {
  const {
    tool,
    penColor,
    penWidth,
    setTool,
    setPen,
    clearStrokes,
    selectedStrokeIds,
    setSelectedStrokeIds,
  } = useAppStore();

  return (
    <aside
      className="glass-panel"
      style={{
        width: 260,
        background: 'rgba(58, 47, 74, 0.6)', /* translucent fantasy surface */
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderRight: '1px solid rgba(90, 74, 106, 0.45)',
        borderBottom: '1px solid rgba(90, 74, 106, 0.45)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        flexShrink: 0,
        boxShadow: 'inset 0 0 20px rgba(0,0,0,0.35)',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: 14,
          borderBottom: '1px solid rgba(90, 74, 106, 0.3)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            background: 'linear-gradient(135deg, var(--accent), var(--pixel-yellow))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 12,
            color: '#000',
            boxShadow: '0 2px 4px rgba(0,0,0,0.3)',
          }}
        >
          B
        </div>
        <div style={{ fontWeight: 800, letterSpacing: 0.5, fontSize: 14, fontFamily: 'Courier New, monospace', color: 'var(--text)' }}>
          BitPads
        </div>
      </div>

      {/* Tools */}
      <div style={{ padding: 12, borderBottom: '1px solid rgba(90, 74, 106, 0.25)' }}>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, fontWeight: 700 }}>
          Tool
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {TOOLS.map((t) => {
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTool(t.id)}
                title={t.label}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 10,
                  background: active
                    ? 'rgba(218, 112, 214, 0.2)'
                    : 'rgba(255,255,255,0.06)',
                  border: active
                    ? '2px solid var(--border-focus)'
                    : '1px solid rgba(90, 74, 106, 0.35)',
                  color: active ? 'var(--border-focus)' : 'var(--text-muted)',
                  fontSize: 18,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'all 0.15s',
                  boxShadow: active
                    ? '0 0 0 4px rgba(218, 112, 214, 0.15), inset 0 2px 4px rgba(0,0,0,0.2)'
                    : 'inset 0 2px 4px rgba(0,0,0,0.15)',
                }}
              >
                {t.icon}
                <span style={{ position: 'absolute', left: -9999 }}>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Color */}
      <div style={{ padding: 12, borderBottom: '1px solid rgba(90, 74, 106, 0.25)' }}>
        <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, fontWeight: 700 }}>
          Color
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
          {PALETTE.map((c) => (
            <button
              key={c}
              onClick={() => setPen(c, penWidth)}
              title={c}
              style={{
                height: 30,
                borderRadius: 7,
                background: c,
                border: penColor === c ? '2px solid #fff' : '1px solid rgba(0,0,0,0.35)',
                cursor: 'pointer',
                boxShadow: penColor === c ? '0 0 0 2px rgba(255,255,255,0.9)' : '0 2px 4px rgba(0,0,0,0.3)',
                transition: 'transform 0.1s',
              }}
            />
          ))}
        </div>
      </div>

      {/* Width */}
      <div style={{ padding: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6, fontWeight: 700 }}>
          <span>Width</span>
          <span style={{ color: 'var(--text)' }}>{penWidth}</span>
        </div>
        <input
          type="range"
          min="1"
          max="12"
          value={penWidth}
          onChange={(e) => setPen(penColor, Number(e.target.value))}
          style={{
            width: '100%',
            accentColor: 'var(--border-focus)',
            cursor: 'pointer',
            marginTop: 2,
          }}
        />
      </div>

      {/* Actions: clear + delete selection */}
      <div style={{ marginTop: 'auto', padding: 12, borderTop: '1px solid rgba(90, 74, 106, 0.25)', display: 'flex', gap: 8 }}>
        <button
          onClick={() => {
            clearStrokes();
            setSelectedStrokeIds([]);
          }}
          style={{
            flex: 1,
            padding: 8,
            borderRadius: 8,
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(90, 74, 106, 0.35)',
            color: 'var(--text-muted)',
            fontSize: 11,
            fontWeight: 700,
            fontFamily: 'Courier New, monospace',
            cursor: 'pointer',
            transition: 'all 0.15s',
          }}
        >
          Clear
        </button>
        <button
          onClick={() => setSelectedStrokeIds([])}
          disabled={selectedStrokeIds.length === 0}
          style={{
            flex: 1,
            padding: 8,
            borderRadius: 8,
            background: selectedStrokeIds.length ? 'rgba(218, 112, 214, 0.15)' : 'rgba(255,255,255,0.06)',
            border: selectedStrokeIds.length ? '1px solid var(--border-focus)' : '1px solid rgba(90, 74, 106, 0.35)',
            color: selectedStrokeIds.length ? 'var(--border-focus)' : 'var(--text-muted)',
            fontSize: 11,
            fontWeight: 700,
            fontFamily: 'Courier New, monospace',
            cursor: selectedStrokeIds.length ? 'pointer' : 'default',
            opacity: selectedStrokeIds.length ? 1 : 0.45,
            transition: 'all 0.15s',
          }}
        >
          Deselect
        </button>
      </div>
    </aside>
  );
}
