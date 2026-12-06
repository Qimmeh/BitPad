/* frontend/src/components/Icon.tsx — inline SVG icons (no emoji font needed).
 * Uses currentColor so icons inherit text colour and stay crisp at any size.
 */
import type { CSSProperties } from 'react';

export type IconName =
  | 'home'
  | 'note'
  | 'grid'
  | 'folder'
  | 'gear'
  | 'plus'
  | 'close'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'arrow-left'
  | 'back'
  | 'search'
  | 'trash';

const PATHS: Record<IconName, string> = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5',
  note: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  gear: 'M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  pen: 'M4 20l3.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11zM14.5 5.5l4 4',
  highlighter: 'M5 16l3 3 11-11-3-3zM5 16l-2 5 5-2M10 21h10',
  eraser: 'M7 21h11M4 15l7-7 6 6-6 6H8zM11 8l3-3 6 6-3 3',
  lasso: 'M12 4c4.4 0 8 2.5 8 5.6 0 2.6-2.3 4.7-5.5 5.4M12 4C7.6 4 4 6.5 4 9.6c0 2.2 1.7 4 4.2 5M9 15c0 2.2-.7 3-2 3.6-.9.4-1.6 1.2-1.6 2.1',
  'arrow-left': 'M19 12H5M11 6l-6 6 6 6',
  back: 'M15 5l-7 7 7 7',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5',
  trash: 'M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6',
};

export default function Icon({
  name,
  size = 18,
  color = 'currentColor',
  style,
  strokeWidth = 1.8,
}: {
  name: IconName;
  size?: number;
  color?: string;
  style?: CSSProperties;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
