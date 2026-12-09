/* frontend/src/components/PagesSidebar.tsx — Right-side page navigator sidebar. */
import Icon from '@/components/Icon';
import { A4 } from '@/types';
import type { PaperStyle, Stroke } from '@/types';

const PAGE_W = A4.width;
const PAGE_H = A4.height;
const PAGE_GAP = 28;

export default function PagesSidebar({
  pageCount,
  currentPage,
  strokes,
  paperStyle,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onMovePage,
  onClearPage,
  onDeletePage,
  onClose,
}: {
  pageCount: number;
  currentPage: number;
  strokes: Stroke[];
  paperStyle: PaperStyle;
  onSelectPage: (pageIndex: number) => void;
  onAddPage: () => void;
  onDuplicatePage: (pageIndex: number) => void;
  onMovePage: (fromIndex: number, toIndex: number) => void;
  onClearPage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onClose: () => void;
}) {
  const pitch = PAGE_H + PAGE_GAP;

  const strokesOnPage = (pageIdx: number): Stroke[] => {
    const top = pageIdx * pitch;
    const bottom = top + PAGE_H;
    return strokes.filter((s) => s.points.some((p) => p.y >= top && p.y <= bottom));
  };

  return (
    <aside
      className="no-drag"
      style={{
        width: 236,
        flexShrink: 0,
        height: '100%',
        background: 'var(--bg-elevated)',
        borderLeft: '1px solid var(--border)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 55,
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Icon name="pages" size={16} color="var(--pixel-yellow)" />
        <span
          style={{
            fontFamily: 'var(--font-pixel)',
            fontSize: 12,
            letterSpacing: 0.6,
            color: 'var(--text)',
            flex: 1,
          }}
        >
          Pages ({pageCount})
        </span>
        <button
          onClick={onAddPage}
          title="Add blank page"
          className="icon-btn"
          style={{
            width: 28,
            height: 28,
            background: 'rgba(250, 204, 21, 0.14)',
            borderColor: 'rgba(250, 204, 21, 0.35)',
            color: 'var(--pixel-yellow)',
          }}
        >
          <Icon name="plus" size={14} />
        </button>
        <button onClick={onClose} title="Close pages sidebar" className="icon-btn" style={{ width: 28, height: 28 }}>
          <Icon name="close" size={14} />
        </button>
      </div>

      {/* Page thumbnails */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {Array.from({ length: pageCount }).map((_, idx) => {
          const active = idx === currentPage;
          const pageStrokes = strokesOnPage(idx);
          const pageTop = idx * pitch;

          return (
            <div
              key={idx}
              style={{
                borderRadius: 12,
                padding: 8,
                background: active ? 'rgba(168, 85, 247, 0.14)' : 'var(--surface)',
                border: active ? '2px solid var(--accent)' : '1px solid var(--border)',
                transition: 'border-color 0.15s ease, background 0.15s ease',
              }}
            >
              <button
                onClick={() => onSelectPage(idx)}
                style={{
                  width: '100%',
                  display: 'block',
                  borderRadius: 8,
                  overflow: 'hidden',
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: 'var(--canvas-paper)',
                  aspectRatio: `${PAGE_W} / ${PAGE_H}`,
                }}
                title={`Jump to Page ${idx + 1}`}
              >
                <svg viewBox={`0 0 ${PAGE_W} ${PAGE_H}`} width="100%" height="100%">
                  <rect width={PAGE_W} height={PAGE_H} fill="#0d111a" />
                  {paperStyle === 'ruled' &&
                    Array.from({ length: 24 }).map((_, r) => (
                      <line
                        key={r}
                        x1={32}
                        y1={64 + r * 44}
                        x2={PAGE_W - 32}
                        y2={64 + r * 44}
                        stroke="rgba(148,163,184,0.16)"
                        strokeWidth={2}
                      />
                    ))}
                  {paperStyle === 'grid' &&
                    Array.from({ length: 16 }).map((_, c) => (
                      <line
                        key={c}
                        x1={c * 50}
                        y1={0}
                        x2={c * 50}
                        y2={PAGE_H}
                        stroke="rgba(148,163,184,0.12)"
                        strokeWidth={2}
                      />
                    ))}
                  {pageStrokes.map((s) => {
                    if (s.points.length === 0) return null;
                    if (s.points.length === 1) {
                      return (
                        <circle
                          key={s.id}
                          cx={s.points[0].x}
                          cy={s.points[0].y - pageTop}
                          r={Math.max(s.width / 2, 2)}
                          fill={s.color}
                        />
                      );
                    }
                    return (
                      <polyline
                        key={s.id}
                        points={s.points.map((p) => `${p.x},${p.y - pageTop}`).join(' ')}
                        fill="none"
                        stroke={s.color}
                        strokeWidth={Math.max(s.width, 3)}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={s.width >= 18 ? 0.45 : 1}
                      />
                    );
                  })}
                </svg>
              </button>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 8,
                  padding: '0 2px',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <button
                  onClick={() => onSelectPage(idx)}
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: active ? '#e9d5ff' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flex: '1 1 72px',
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      padding: '1px 6px',
                      borderRadius: 5,
                      background: active ? 'var(--accent)' : 'var(--surface-lift)',
                      color: active ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span>{pageStrokes.length} strokes</span>
                </button>

                <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button
                    onClick={() => onMovePage(idx, idx - 1)}
                    title={`Move page ${idx + 1} up`}
                    aria-label={`Move page ${idx + 1} up`}
                    disabled={idx === 0}
                    className="icon-btn page-action"
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    onClick={() => onMovePage(idx, idx + 1)}
                    title={`Move page ${idx + 1} down`}
                    aria-label={`Move page ${idx + 1} down`}
                    disabled={idx === pageCount - 1}
                    className="icon-btn page-action"
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button
                    onClick={() => onDuplicatePage(idx)}
                    title={`Duplicate page ${idx + 1}`}
                    aria-label={`Duplicate page ${idx + 1}`}
                    className="icon-btn page-action"
                  >
                    <Icon name="copy" size={16} />
                  </button>
                  {pageStrokes.length > 0 && (
                    <button
                      onClick={() => onClearPage(idx)}
                      title={`Clear page ${idx + 1}`}
                      aria-label={`Clear page ${idx + 1}`}
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                    >
                      <Icon name="eraser" size={13} />
                    </button>
                  )}
                  {pageCount > 1 && (
                    <button
                      onClick={() => onDeletePage(idx)}
                      title={`Delete page ${idx + 1}`}
                      aria-label={`Delete page ${idx + 1}`}
                      className="icon-btn"
                      style={{ width: 24, height: 24, color: 'var(--coral)' }}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer add button */}
      <div style={{ padding: 12, borderTop: '1px solid var(--border)' }}>
        <button className="btn primary" onClick={onAddPage} style={{ width: '100%' }}>
          <Icon name="plus" size={14} /> Add Page
        </button>
      </div>
    </aside>
  );
}
