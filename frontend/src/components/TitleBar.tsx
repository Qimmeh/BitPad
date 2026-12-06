/* frontend/src/components/TitleBar.tsx — Custom title bar for frameless Electron window.
 * Provides drag region, exit/minimize/resize buttons with glass card styling.
 * -webkit-app-region: drag on the content area (except buttons)
 * -webkit-app-region: no-drag on all buttons
 * Calls window.api minimize/maximize/close via the preload script.
 */
import React from 'react';

/* ---------- TitleBar ---------- */

const titleBarStyle: React.CSSProperties = {
  height: 36,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  padding: '0 8px',
  background: 'rgba(18, 18, 20, 0.8)',
  backdropFilter: 'blur(12px)',
  WebkitBackdropFilter: 'blur(12px)',
  borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
  userSelect: 'none',
};

/* ---------- TitleBar ---------- */

export default function TitleBar() {
  return (
    <header style={titleBarStyle} className="title-bar-drag">
      {/* Title area — draggable */}
      <div className="title-bar-drag">BitPad</div>

      {/* Button group — right-aligned */}
      <div style={{ display: 'flex', gap: 4 }}>
        {/* Minimize button */}
        <button onClick={() => (window as any).api.minimizeWindow()} title="Minimize" className="title-bar-button glass-btn">
          –
        </button>

        {/* Maximize/Restore button */}
        <button onClick={() => (window as any).api.maximizeWindow()} title="Maximize" className="title-bar-button glass-btn">
          ❐
        </button>

        {/* Close button */}
        <button onClick={() => (window as any).api.closeWindow()} title="Close" className="title-bar-button glass-btn">
          ×
        </button>
      </div>
    </header>
  );
}