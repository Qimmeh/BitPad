/* frontend/src/components/TitleBar.tsx — Custom frameless title bar (Codédex midnight arcade style). */
import Icon from '@/components/Icon';

export default function TitleBar({
  noteTitle,
  appZoom = 1,
  onAppZoomChange,
}: {
  noteTitle?: string;
  appZoom?: number;
  onAppZoomChange?: (factor: number) => void;
}) {
  const hasElectron = typeof window !== 'undefined' && !!window.api?.minimizeWindow;

  return (
    <header
      className="title-bar-drag"
      style={{
        height: 40,
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 12px',
        background: '#0c111d',
        borderBottom: '1px solid var(--border)',
        userSelect: 'none',
        zIndex: 80,
      }}
    >
      {/* Left: Codédex-style pixel logo */}
      <div className="title-bar-drag" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            background: 'linear-gradient(135deg, var(--pixel-yellow), #f59e0b)',
            borderBottom: '2px solid var(--pixel-yellow-shadow)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--font-pixel)',
            fontSize: 12,
            fontWeight: 700,
            color: '#0f1523',
          }}
        >
          B
        </div>
        <span
          style={{
            fontFamily: 'var(--font-pixel)',
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: 0.8,
            color: 'var(--text)',
          }}
        >
          BitPads
        </span>
        {noteTitle !== undefined && (
          <>
            <span style={{ color: 'var(--text-dim)', fontSize: 12 }}>/</span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text-muted)',
                maxWidth: 260,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {noteTitle || 'Untitled Note'}
            </span>
          </>
        )}
      </div>

      {/* Right: window controls (28x28 uniform, safe if opened in browser) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {onAppZoomChange && (
          <div className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 4, marginRight: 8 }}>
            <button className="title-bar-button icon-btn" title="Make app UI smaller (Ctrl+-)" aria-label="Decrease app size" style={{ width: 26, height: 26 }} onClick={() => onAppZoomChange(appZoom - 0.01)}>−</button>
            <input
              type="range"
              min="0.5"
              max="2"
              step="any"
              value={appZoom}
              onChange={(event) => onAppZoomChange(Number(event.target.value))}
              aria-label="App size"
              title="Drag to fine-tune app size from 50% to 200%"
              style={{ width: 96, accentColor: 'var(--pixel-yellow)', cursor: 'pointer' }}
            />
            <button className="title-bar-button icon-btn" title="Reset app UI size to 100% (Ctrl+0)" aria-label="Reset app size" style={{ minWidth: 46, height: 26, fontSize: 10, fontVariantNumeric: 'tabular-nums' }} onClick={() => onAppZoomChange(1)}>{(appZoom * 100).toFixed(appZoom * 100 % 1 ? 1 : 0)}%</button>
            <button className="title-bar-button icon-btn" title="Make app UI larger (Ctrl++)" aria-label="Increase app size" style={{ width: 26, height: 26 }} onClick={() => onAppZoomChange(appZoom + 0.01)}>+</button>
          </div>
        )}
        {hasElectron && (
          <>
            <button
              onClick={() => window.api?.minimizeWindow?.()}
              title="Minimize"
              className="title-bar-button icon-btn"
              style={{ width: 28, height: 28 }}
            >
              <Icon name="minimize" size={14} />
            </button>
            <button
              onClick={() => window.api?.maximizeWindow?.()}
              title="Maximize / Restore"
              className="title-bar-button icon-btn"
              style={{ width: 28, height: 28 }}
            >
              <Icon name="maximize" size={13} />
            </button>
            <button
              onClick={() => window.api?.closeWindow?.()}
              title="Close"
              className="title-bar-button icon-btn"
              style={{
                width: 28,
                height: 28,
                color: '#fda4af',
                background: 'rgba(251, 113, 133, 0.12)',
                borderColor: 'rgba(251, 113, 133, 0.25)',
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
