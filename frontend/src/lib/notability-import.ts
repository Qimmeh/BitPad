/* frontend/src/lib/notability-import.ts — Browser-compatible .note decoder.
 *
 * Decodes a Notability .note file (ZIP + binary plist Session.plist) into
 * BitPads strokes. Uses only browser APIs (pako for zlib, Uint8Array instead
 * of Buffer) so it works on iPad Safari and desktop browsers without Electron.
 *
 * Format (reverse-engineered, confirmed):
 *   .note = ZIP archive with a GUID-named folder containing Session.plist
 *   Session.plist = Apple binary plist with drawing keys:
 *     curvespoints : base64 → Float32Array of [x1,y1,x2,y2,...] (big-endian)
 *     curvesnumpoints : base64 → Int32Array, point count per curve
 *     curveswidth  : base64 → Float32Array, stroke width per curve
 *     curvescolors : base64 → UInt32Array RGBA per curve
 */
import * as pako from 'pako';
import type { Stroke } from '@/types';

/* ------------------------------------------------------------------ */
/*  ZIP reader (central directory walk, raw/deflate members)          */
/* ------------------------------------------------------------------ */

interface ZipEntry {
  name: string;
  method: number;        // 0 = stored, 8 = deflated
  compressedSize: number;
  uncompressedSize: number;
  dataOffset: number;
}

function readUInt32LE(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24);
}

function readUInt16LE(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}

function parseZip(buffer: Uint8Array): ZipEntry[] {
  const searchFrom = Math.max(0, buffer.length - 65536);
  let eocd = -1;
  for (let i = buffer.length - 4; i >= searchFrom; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('not a .note zip: EOCD signature not found');

  const cdOffset = readUInt32LE(buffer, eocd + 16);
  const cdCount = readUInt16LE(buffer, eocd + 10);
  const entries: ZipEntry[] = [];

  for (let i = cdOffset, n = 0; n < cdCount; n++) {
    if (readUInt32LE(buffer, i) !== 0x02014b50) break; // 'PK\x01\x02'
    const method = readUInt16LE(buffer, i + 10);
    const compressedSize = readUInt32LE(buffer, i + 20);
    const uncompressedSize = readUInt32LE(buffer, i + 24);
    const nameLen = readUInt16LE(buffer, i + 28);
    const extraLen = readUInt16LE(buffer, i + 30);
    const commentLen = readUInt16LE(buffer, i + 32);
    const localHeaderOffset = readUInt32LE(buffer, i + 42);
    const name = new TextDecoder().decode(buffer.subarray(i + 46, i + 46 + nameLen));

    const dataOffset = localHeaderOffset + 30 + nameLen + extraLen;

    entries.push({ name, method, compressedSize, uncompressedSize, dataOffset });
    i += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function inflateEntry(buffer: Uint8Array, entry: ZipEntry): Uint8Array {
  const raw = buffer.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  if (entry.method === 8) return pako.inflateRaw(raw);
  return new Uint8Array(raw);
}

/* ------------------------------------------------------------------ */
/*  Apple binary plist parser (big-endian)                            */
/* ------------------------------------------------------------------ */

function readUIntBE(b: Uint8Array, o: number, len: number): number {
  let v = 0;
  for (let i = 0; i < len; i++) v = (v << 8) | b[o + i];
  return v;
}

function readUtf16be(buffer: Uint8Array, start: number, charCount: number): string {
  const view = new DataView(buffer.buffer, buffer.byteOffset + start, charCount * 2);
  let out = '';
  for (let i = 0; i < charCount; i++) out += String.fromCharCode(view.getUint16(i * 2, false));
  return out;
}

function readIntObject(b: Uint8Array, o: number): { consumed: number; value: number } {
  const n = b[o] & 0x0f;
  const byteCount = 1 << n;
  const val = readUIntBE(b, o + 1, byteCount);
  return { consumed: 1 + byteCount, value: val };
}

function readCount(info: number, b: Uint8Array, o: number): { consumed: number; value: number } {
  if (info !== 0x0f) return { consumed: 0, value: info };
  return readIntObject(b, o);
}

interface PlistTrailer {
  offsetSize: number;
  objectRefSize: number;
  numObjects: number;
  topObject: number;
  offsetTableOffset: number;
}

function readTrailer(b: Uint8Array): PlistTrailer {
  const t = b.subarray(b.length - 32);
  return {
    offsetSize: t[6],
    objectRefSize: t[7],
    numObjects: Number(readBigUInt64BE(t, 8)),
    topObject: Number(readBigUInt64BE(t, 16)),
    offsetTableOffset: Number(readBigUInt64BE(t, 24)),
  };
}

function readBigUInt64BE(b: Uint8Array, o: number): bigint {
  let v = 0n;
  for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(b[o + i]);
  return v;
}

function parseBinaryPlist(buffer: Uint8Array): any {
  const magic = new TextDecoder().decode(buffer.subarray(0, 8));
  if (magic !== 'bplist00') throw new Error('not a binary plist: bad magic header');

  const { offsetSize, objectRefSize, numObjects, topObject, offsetTableOffset } =
    readTrailer(buffer);
  const offsets: number[] = [];
  for (let i = 0; i < numObjects; i++) {
    offsets.push(Number(readUIntBE(buffer, offsetTableOffset + i * offsetSize, offsetSize)));
  }

  const cache: any[] = new Array(numObjects);
  function readObject(index: number): any {
    const cached = cache[index];
    if (cached !== undefined) return cached;
    const off = 8 + offsets[index];
    const marker = buffer[off];
    const type = marker >> 4;
    const info = marker & 0x0f;
    const pos = off + 1;
    let result: any;
    switch (type) {
      case 0x0:
        result = info === 0 ? null : info === 8 ? false : info === 9 ? true : null;
        break;
      case 0x1: {
        const byteCount = 1 << info;
        result = readUIntBE(buffer, pos, byteCount);
        break;
      }
      case 0x2: {
        const byteCount = 1 << info;
        const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
        result = byteCount === 8 ? view.getFloat64(pos, false) : view.getFloat32(pos, false);
        break;
      }
      case 0x3: {
        const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
        result = new Date(view.getFloat64(pos, false) * 1000 + 978307200000);
        break;
      }
      case 0x4: {
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = new TextDecoder().decode(buffer.subarray(start, start + len));
        break;
      }
      case 0x5: {
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = new TextDecoder().decode(buffer.subarray(start, start + len));
        break;
      }
      case 0x6: {
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = readUtf16be(buffer, start, len);
        break;
      }
      case 0x8: {
        result = readUIntBE(buffer, pos, info + 1);
        break;
      }
      case 0xa: {
        const { consumed, value: count } = readCount(info, buffer, pos);
        const start = pos + consumed;
        const refs: number[] = [];
        for (let i = 0; i < count; i++)
          refs.push(readUIntBE(buffer, start + i * objectRefSize, objectRefSize));
        result = refs.map(readObject);
        break;
      }
      case 0xd: {
        const { consumed, value: count } = readCount(info, buffer, pos);
        const start = pos + consumed;
        const keyRefs: number[] = [];
        for (let i = 0; i < count; i++)
          keyRefs.push(readUIntBE(buffer, start + i * objectRefSize, objectRefSize));
        const valStart = start + count * objectRefSize;
        const valRefs: number[] = [];
        for (let i = 0; i < count; i++)
          valRefs.push(readUIntBE(buffer, valStart + i * objectRefSize, objectRefSize));
        const obj: Record<string, any> = {};
        for (let i = 0; i < count; i++)
          obj[String(readObject(keyRefs[i]))] = readObject(valRefs[i]);
        result = obj;
        break;
      }
      default:
        result = null;
    }
    cache[index] = result;
    return result;
  }
  return readObject(topObject);
}

/* ------------------------------------------------------------------ */
/*  Drawing-data extraction                                           */
/* ------------------------------------------------------------------ */

function readFloatsBE(buffer: Uint8Array): number[] {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
  const count = buffer.length / 4;
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getFloat32(i * 4, false);
  return out;
}

function readIntsBE(buffer: Uint8Array): number[] {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
  const count = buffer.length / 4;
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getInt32(i * 4, false);
  return out;
}

function readRGBA(buffer: Uint8Array): { r: number; g: number; b: number; a: number }[] {
  const out: { r: number; g: number; b: number; a: number }[] = [];
  for (let i = 0; i + 3 < buffer.length; i += 4) {
    out.push({ r: buffer[i], g: buffer[i + 1], b: buffer[i + 2], a: buffer[i + 3] });
  }
  return out;
}

function collectCurves(obj: any, out: any[]): void {
  if (Array.isArray(obj)) { obj.forEach((v) => collectCurves(v, out)); return; }
  if (obj && typeof obj === 'object') {
    if (typeof obj.curvespoints === 'string') out.push(obj);
    for (const k of Object.keys(obj)) collectCurves(obj[k], out);
  }
}

function rgbaToHex(c: { r: number; g: number; b: number; a: number }): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

/* Decode a .note ZIP buffer (ArrayBuffer) into BitPads notes with strokes. */
export function decodeNoteFile(buffer: ArrayBuffer): {
  notes: Array<{
    id: string;
    title: string;
    strokes: Stroke[];
    updatedAt: number;
    createdAt: number;
    folderId: string | null;
  }>;
  folders: Array<{ id: string; title: string }>;
} {
  const buf = new Uint8Array(buffer);
  let entries: ZipEntry[];
  try {
    entries = parseZip(buf);
  } catch {
    return { notes: [], folders: [] };
  }

  const sessionEntry = entries.find((e) => e.name.toLowerCase().endsWith('session.plist'));
  if (!sessionEntry) return { notes: [], folders: [] };

  let root: any;
  try {
    root = parseBinaryPlist(inflateEntry(buf, sessionEntry));
  } catch {
    return { notes: [], folders: [] };
  }

  const curves: any[] = [];
  collectCurves(root, curves);

  const strokes: Stroke[] = [];
  for (const c of curves) {
    const pointsB64 = c.curvespoints;
    if (!pointsB64) continue;
    let pointsBuf: Uint8Array;
    try {
      pointsBuf = new Uint8Array(atob(pointsB64).split('').map((ch) => ch.charCodeAt(0)));
    } catch {
      continue;
    }
    const points = readFloatsBE(pointsBuf);

    let numPoints: number[];
    if (c.curvesnumpoints) {
      try {
        numPoints = readIntsBE(
          new Uint8Array(atob(c.curvesnumpoints).split('').map((ch) => ch.charCodeAt(0))),
        );
      } catch {
        numPoints = [points.length / 2];
      }
    } else {
      numPoints = [points.length / 2];
    }

    let widths: number[] = [8];
    if (c.curveswidth) {
      try {
        widths = readFloatsBE(
          new Uint8Array(atob(c.curveswidth).split('').map((ch) => ch.charCodeAt(0))),
        );
      } catch {
        widths = [8];
      }
    }

    let colors: { r: number; g: number; b: number; a: number }[] = [{ r: 0, g: 0, b: 0, a: 255 }];
    if (c.curvescolors) {
      try {
        colors = readRGBA(
          new Uint8Array(atob(c.curvescolors).split('').map((ch) => ch.charCodeAt(0))),
        );
      } catch {
        colors = [{ r: 0, g: 0, b: 0, a: 255 }];
      }
    }

    let ptIdx = 0;
    for (let ci = 0; ci < numPoints.length; ci++) {
      const n = Math.max(0, Math.min(numPoints[ci], (points.length - ptIdx) / 2));
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        pts.push({ x: points[ptIdx + 2 * i], y: points[ptIdx + 2 * i + 1] });
      }
      ptIdx += n * 2;
      if (pts.length === 0) continue;
      const width = Math.max(widths[ci] ?? widths[0] ?? 8, 1);
      const color = rgbaToHex(colors[ci] ?? colors[0] ?? { r: 0, g: 0, b: 0, a: 255 });
      strokes.push({ id: crypto.randomUUID(), color, width, points: pts, style: 'uniform' });
    }
  }

  const now = Date.now();
  const noteId = crypto.randomUUID();
  const note = {
    id: noteId,
    title: 'Imported from Notability',
    strokes,
    updatedAt: now,
    createdAt: now,
    folderId: null,
  };
  return { notes: [note], folders: [] };
}
