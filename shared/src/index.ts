// shared/src/index.ts — shared types between frontend (renderer) and backend (electron)

export type Stroke = {
  id: string;
  color: string;
  width: number;
  points: { x: number; y: number }[];
};

export type Note = {
  id: string;
  title: string;
  strokes: Stroke[];
  updatedAt: number;
  createdAt: number;
};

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
};
