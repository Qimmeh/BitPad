/* frontend/src/components/TitleBar.tsx — Custom frameless title bar. */
import Icon from '@/components/Icon';

export default function TitleBar({
  noteTitle,
  onOpenQuickSearch,
}: {
  noteTitle?: string;
  onOpenQuickSearch?: () => void;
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
      {/* Left: BitPads mascot and wordmark */}
      <div className="title-bar-drag" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <img src="./bitpad-mascot.svg" alt="" aria-hidden="true" style={{ width: 25, height: 25, borderRadius: 7 }} />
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

      {/* Right: quick search & window controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {onOpenQuickSearch && (
          <button
            onClick={onOpenQuickSearch}
            className="title-bar-button icon-btn"
            title="Quick search notes & folders"
            style={{
              height: 30,
              padding: '0 10px',
              gap: 6,
              fontSize: 12,
              color: 'var(--text-muted)',
              marginRight: hasElectron ? 4 : 0,
            }}
          >
            <Icon name="search" size={13} />
            <span>Search</span>
          </button>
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
