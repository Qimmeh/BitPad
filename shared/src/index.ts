// shared/src/index.ts — shared types between frontend (renderer) and backend (electron)

export type PaperStyle = 'blank' | 'dots' | 'ruled' | 'grid';
export type PaperTheme = 'dark' | 'warm' | 'light';
export type ToolId = 'pen' | 'pencil' | 'highlighter' | 'eraser' | 'lasso' | 'hand' | 'shapes' | 'text';
export type ShapeKind = 'line' | 'rect' | 'circle' | 'arrow';

export type TextBox = {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
};

export type Stroke = {
  id: string;
  color: string;
  width: number;
  points: { x: number; y: number }[];
  /* Stroke style: uniform (constant width), pressure (width fades along the
   * stroke), dashed, or dotted. Defaults to 'uniform'. */
  style: 'uniform' | 'pressure' | 'dashed' | 'dotted';
};

export type NoteImage = {
  id: string;
  name: string;
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

/* Folder — a real container for notes (not a note whose title starts with
 * "Folder"). Stored as its own JSON file so the hierarchy survives restarts. */
export type Folder = {
  id: string;
  title: string;
  color: string;
  createdAt: number;
  updatedAt: number;
};

export type Note = {
  id: string;
  title: string;
  strokes: Stroke[];
  texts?: TextBox[];
  updatedAt: number;
  createdAt: number;
  folderId: string | null; /* null = top-level (unfiled) */
  paperStyle?: PaperStyle;
  pageCount?: number;
  attachment?: { name: string; type: string; dataUrl: string };
  pageBackgrounds?: string[];
  images?: NoteImage[];
  viewport?: { scrollLeft: number; scrollTop: number; zoom: number };
  /** Server sync baseline used to detect concurrent edits; safe to persist locally. */
  syncState?: { revision: number; contentHash: string };
};

/* A4 page geometry at 96 CSS px per inch (210 × 297 mm). The canvas is laid
 * out in these units, so a stroke drawn at any zoom level keeps its position
 * relative to the page. */
export const A4 = {
  width: 794,
  height: 1123,
  /* mm, for the page footer label */
  mmWidth: 210,
  mmHeight: 297,
} as const;

export type AppTheme = {
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentDim: string;
};

// Paleto 16-color palette — pixel retro RPG / fantasy adventure
export const PALETTE: string[] = [
  '#D2B48C', // tan / parchment
  '#FFDAB9', // light gold
  '#8B4513', // saddle brown
  '#2F4F4F', // dark slate
  '#DA70D6', // magic violet
  '#DEB887', // burlywood
  '#5F9EA0', // cadet blue
  '#6699FF', // soft blue
  '#FF69B4', // hot pink
  '#ADFF2F', // green yellow
  '#1E90FF', // dodger blue
  '#FFD700', // gold
  '#FF4500', // orange red
  '#4682B4', // steel blue
  '#2E8B57', // sea green
  '#FFB6C1', // light pink
];

export const THEME: AppTheme = {
  background: '#2A1F2E', // deep fantasy purple
  surface: '#3A2F4A',    // card surface
  border: '#5A4A6A',     // muted border
  text: '#F0E6D2',       // parchment text
  textMuted: '#B9A8B8',  // muted text
  accent: '#DA70D6',     // magic violet
  accentDim: '#6A3D7A',  // dim accent
};

export const EMPTY_NOTE: Note = {
  id: '',
  title: 'Untitled',
  strokes: [],
  updatedAt: Date.now(),
  createdAt: Date.now(),
  folderId: null,
};

export const EMPTY_FOLDER: Folder = {
  id: '',
  title: 'Untitled Folder',
  color: '#FFD700',
  createdAt: Date.now(),
  updatedAt: Date.now(),
};
