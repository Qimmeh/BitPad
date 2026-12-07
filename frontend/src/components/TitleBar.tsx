/* frontend/src/components/TitleBar.tsx — Custom title bar for frameless Electron window.
 * Provides drag region, exit/minimize/resize buttons with glass card styling.
 * -webkit-app-region: drag on the content area (except buttons)
 * -webkit-app-region: no-drag on all buttons
 * Calls window.api minimize/maximize/close via the preload script.
 */
import React from 'react';

/* ---------- TitleBar ---------- */

const titleBarStyle: React.CSSProperties = {
  height: 40,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 14px',
  background: 'rgba(18, 18, 20, 0.55)',
  backdropFilter: 'blur(24px) saturate(200%)',
  WebkitBackdropFilter: 'blur(24px) saturate(200%)',
  borderBottom: '1px solid rgba(255, 255, 255, 0.18)',
  userSelect: 'none',
};

/* ---------- TitleBar ---------- */

export default function TitleBar() {
  return (
    <header style={titleBarStyle} className="title-bar-drag">
      {/* Title area — draggable */}
      <div className="title-bar-drag">
        BitPads
      </div>

      {/* Button group — right-aligned */}
      <div style={{ display: 'flex', gap: 6 }}>
        {/* Minimize button */}
        <button
          onClick={() => (window as any).api.minimizeWindow()}
          title="Minimize"
          className="title-bar-button glass-btn"
        >
          –
        </button>

        {/* Maximize/Restore button */}
        <button
          onClick={() => (window as any).api.maximizeWindow()}
          title="Maximize"
          className="title-bar-button glass-btn"
        >
          ❐
        </button>

        {/* Close button */}
        <button
          onClick={() => (window as any).api.closeWindow()}
          title="Close"
          className="title-bar-button glass-btn"
          style={{
            background: 'rgba(255, 69, 0, 0.2)',
            borderColor: 'rgba(255, 69, 0, 0.4)',
            color: '#FF4500',
          }}
        >
          ×
        </button>
      </div>
    </header>
  );
}