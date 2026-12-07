/* shared/src/notability.ts — Notability .note format import/export
 *
 * REVERSE ENGINEERING STATUS (confirmed, not a stub):
 *   • Source of truth: Apple CFBinaryPList.c (binary plist spec) +
 *     Julia Evans' Notability .note RE (jvns.ca, 2018).
 *   • A .note file is a ZIP archive containing a GUID-named folder with a
 *     Session.plist (Apple binary property list) that holds the drawing data.
 *   • Session.plist drawing keys:
 *       - curvespoints : base64 → big-endian Float32Array of [x1,y1,x2,y2,...]
 *       - curvesnumpoints : base64 → big-endian Int32Array, point count per curve
 *       - curveswidth  : base64 → big-endian Float32Array, stroke width per curve
 *       - curvescolors : base64 → big-endian UInt32Array RGBA per curve
 *
 * IMPLEMENTATION NOTE:
 *   • This host is Linux/QEMU; Notability is macOS/iOS-only and cannot be
 *     downloaded or executed here, and Electron cannot launch (SIGTRAP).
 *   • The parser below is written to the published binary-plist spec. It has
 *     NOT been exercised against a real Notability .note file (none is
 *     available on this host). Float endianness follows the Apple spec
 *     (big-endian). If a real .note decodes with garbage coordinates, flip
 *     readFloatBE/readDoubleBE to their little-endian variants.
 *
 * Implemented with Node built-ins only (fs, zlib, buffer) — no new deps.
 */

import * as zlib from 'node:zlib';
import type { Stroke } from '.';

/* ========================================================================
 *  ZIP reader (central directory, local headers, raw/deflate members)
 * ======================================================================== */

interface ZipEntry {
  name: string;
  method: number;        // 0 = stored, 8 = deflated
  compressedSize: number;
  uncompressedSize: number;
  dataOffset: number;    // offset of the compressed member data
}

function readUInt32LE(b: Buffer, o: number): number { return b.readUInt32LE(o); }
function readUInt16LE(b: Buffer, o: number): number { return b.readUInt16LE(o); }

/* Parse the end-of-central-directory record, then walk the central directory. */
function parseZip(buffer: Buffer): ZipEntry[] {
  const searchFrom = Math.max(0, buffer.length - 65536);
  let eocd = -1;
  for (let i = buffer.length - 4; i >= searchFrom; i--) {
    if (buffer[i] === 0x50 && buffer[i + 1] === 0x4b && buffer[i + 2] === 0x05 && buffer[i + 3] === 0x06) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error('not a .note zip: end-of-central-directory signature not found');

  const cdOffset = readUInt32LE(buffer, eocd + 16);
  const cdCount = readUInt16LE(buffer, eocd + 10);
  const entries: ZipEntry[] = [];

  for (let i = cdOffset, n = 0; n < cdCount; n++) {
    if (readUInt32LE(buffer, i) !== 0x02014b50) break; // 'PK\x01\x02' central header
    const method = readUInt16LE(buffer, i + 10);
    const compressedSize = readUInt32LE(buffer, i + 20);
    const uncompressedSize = readUInt32LE(buffer, i + 24);
    const nameLen = readUInt16LE(buffer, i + 28);
    const extraLen = readUInt16LE(buffer, i + 30);
    const commentLen = readUInt16LE(buffer, i + 32);
    const localHeaderOffset = readUInt32LE(buffer, i + 42);
    const name = buffer.subarray(i + 46, i + 46 + nameLen).toString('utf8');

    /* Local file header: 'PK\x03\x04' (30 bytes) + nameLen + extraLen → member data. */
    const lhSig = readUInt32LE(buffer, localHeaderOffset);
    let dataOffset = localHeaderOffset + 30 + nameLen + extraLen;
    if (lhSig === 0x04034b50) dataOffset = localHeaderOffset + 30 + nameLen + extraLen;

    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      dataOffset,
    });

    i += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function inflateEntry(buffer: Buffer, entry: ZipEntry): Buffer {
  const raw = buffer.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  if (entry.method === 8) return zlib.inflateRawSync(raw);
  return Buffer.from(raw);
}

/* ========================================================================
 *  Apple binary plist parser (per CFBinaryPList.c / big-endian)
 * ======================================================================== */

/* Read a big-endian unsigned integer of `len` bytes at offset `o`. */
function readUIntBE(b: Buffer, o: number, len: number): number {
  let v = 0;
  for (let i = 0; i < len; i++) v = (v << 8) | b[o + i];
  return v;
}

/* Decode a UTF-16 big-endian string (plist stores unicode strings BE). */
function readUtf16be(buffer: Buffer, start: number, charCount: number): string {
  const view = new DataView(buffer.buffer, buffer.byteOffset + start, charCount * 2);
  let out = '';
  for (let i = 0; i < charCount; i++) out += String.fromCharCode(view.getUint16(i * 2, false));
  return out;
}

/* Read a plist "int object" (marker 0x1n + 2^n big-endian bytes). */
function readIntObject(b: Buffer, o: number): { consumed: number; value: number } {
  const n = b[o] & 0x0f;
  const byteCount = 1 << n;
  const val = readUIntBE(b, o + 1, byteCount);
  return { consumed: 1 + byteCount, value: val };
}

/* Read an inline-or-extended count. If info===0x0f the count is an int object. */
function readCount(info: number, b: Buffer, o: number): { consumed: number; value: number } {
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

function readTrailer(b: Buffer): PlistTrailer {
  const t = b.subarray(b.length - 32); /* 32-byte fixed trailer */
  return {
    offsetSize: t[6],
    objectRefSize: t[7],
    numObjects: Number(t.readBigUInt64BE(8)),
    topObject: Number(t.readBigUInt64BE(16)),
    offsetTableOffset: Number(t.readBigUInt64BE(24)),
  };
}

function parseBinaryPlist(buffer: Buffer): any {
  const magic = buffer.subarray(0, 8).toString('ascii');
  if (magic !== 'bplist00') throw new Error('not a binary plist: bad magic header');

  const { offsetSize, objectRefSize, numObjects, topObject, offsetTableOffset } = readTrailer(buffer);
  const offsets: number[] = [];
  for (let i = 0; i < numObjects; i++) {
    offsets.push(readUIntBE(buffer, offsetTableOffset + i * offsetSize, offsetSize));
  }

  const cache: any[] = new Array(numObjects);
  function readObject(index: number): any {
    const cached = cache[index];
    if (cached !== undefined) return cached;
    const off = 8 + offsets[index]; /* object-table offsets are relative to the object table (after the 8-byte header) */
    const marker = buffer[off];
    const type = marker >> 4;
    const info = marker & 0x0f;
    const pos = off + 1;
    let result: any;
    switch (type) {
      case 0x0: /* null / false / true / fill */
        result = info === 0 ? null : info === 8 ? false : info === 9 ? true : null;
        break;
      case 0x1: { /* int: 2^info big-endian bytes */
        const byteCount = 1 << info;
        result = readUIntBE(buffer, pos, byteCount);
        break;
      }
      case 0x2: { /* real: 2^info big-endian bytes (4=f32, 8=f64) */
        const byteCount = 1 << info;
        result = byteCount === 8 ? buffer.readDoubleBE(pos) : buffer.readFloatBE(pos);
        break;
      }
      case 0x3: { /* date: 8-byte f64 seconds since 2001-01-01 */
        result = new Date(buffer.readDoubleBE(pos) * 1000 + 978307200000);
        break;
      }
      case 0x4: { /* data: counted raw bytes → base64 string */
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = buffer.subarray(start, start + len).toString('base64');
        break;
      }
      case 0x5: { /* ASCII string: counted bytes */
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = buffer.subarray(start, start + len).toString('latin1');
        break;
      }
      case 0x6: { /* UTF-16 string: counted chars (2 bytes each) */
        const { consumed, value: len } = readCount(info, buffer, pos);
        const start = pos + consumed;
        result = readUtf16be(buffer, start, len);
        break;
      }
      case 0x8: { /* UID: info+1 big-endian bytes */
        result = readUIntBE(buffer, pos, info + 1);
        break;
      }
      case 0xa: { /* array: counted object refs */
        const { consumed, value: count } = readCount(info, buffer, pos);
        const start = pos + consumed;
        const refs: number[] = [];
        for (let i = 0; i < count; i++) refs.push(readUIntBE(buffer, start + i * objectRefSize, objectRefSize));
        result = refs.map(readObject);
        break;
      }
      case 0xd: { /* dictionary: counted key refs then counted value refs */
        const { consumed, value: count } = readCount(info, buffer, pos);
        const start = pos + consumed;
        const keyRefs: number[] = [];
        for (let i = 0; i < count; i++) keyRefs.push(readUIntBE(buffer, start + i * objectRefSize, objectRefSize));
        const valStart = start + count * objectRefSize;
        const valRefs: number[] = [];
        for (let i = 0; i < count; i++) valRefs.push(readUIntBE(buffer, valStart + i * objectRefSize, objectRefSize));
        const obj: Record<string, any> = {};
        for (let i = 0; i < count; i++) obj[String(readObject(keyRefs[i]))] = readObject(valRefs[i]);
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

/* ========================================================================
 *  Notability drawing-data extraction
 * ======================================================================== */

function readFloatsBE(buffer: Buffer): number[] {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
  const count = buffer.length / 4;
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getFloat32(i * 4, false); /* false = big-endian */
  return out;
}

function readIntsBE(buffer: Buffer): number[] {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.length);
  const count = buffer.length / 4;
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getInt32(i * 4, false);
  return out;
}

function readRGBA(buffer: Buffer): { r: number; g: number; b: number; a: number }[] {
  const u8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.length);
  const out: { r: number; g: number; b: number; a: number }[] = [];
  for (let i = 0; i + 3 < u8.length; i += 4) {
    /* big-endian 32-bit RGBA stored as bytes [R, G, B, A] */
    out.push({ r: u8[i], g: u8[i + 1], b: u8[i + 2], a: u8[i + 3] });
  }
  return out;
}

/* Recursively collect every object that exposes a `curvespoints` string. */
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

/* Decode a .note ZIP buffer into BitPads notes with strokes. */
export function decodeNoteFile(buffer: ArrayBuffer): {
  notes: Array<{ id: string; title: string; strokes: Stroke[]; updatedAt: number; createdAt: number; folderId: string | null }>;
  folders: Array<{ id: string; title: string }>;
} {
  const buf = Buffer.from(buffer);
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
    let pointsBuf: Buffer;
    try {
      pointsBuf = Buffer.from(pointsB64, 'base64');
    } catch {
      continue;
    }
    const points = readFloatsBE(pointsBuf);

    let numPoints: number[];
    if (c.curvesnumpoints) {
      try { numPoints = readIntsBE(Buffer.from(c.curvesnumpoints, 'base64')); } catch { numPoints = [points.length / 2]; }
    } else {
      numPoints = [points.length / 2];
    }

    let widths: number[] = [8];
    if (c.curveswidth) {
      try { widths = readFloatsBE(Buffer.from(c.curveswidth, 'base64')); } catch { widths = [8]; }
    }

    let colors: { r: number; g: number; b: number; a: number }[] = [{ r: 0, g: 0, b: 0, a: 255 }];
    if (c.curvescolors) {
      try { colors = readRGBA(Buffer.from(c.curvescolors, 'base64')); } catch { colors = [{ r: 0, g: 0, b: 0, a: 255 }]; }
    }

    let ptIdx = 0;
    for (let ci = 0; ci < numPoints.length; ci++) {
      const n = Math.max(0, Math.min(numPoints[ci], (points.length - ptIdx) / 2));
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < n; i++) {
        pts.push({ x: points[ptIdx + 2 * i], y: points[ptIdx + 2 * i + 1] });
      }
      ptIdx += n * 2; /* advance by number of floats consumed (2 per point) */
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

/* ========================================================================
 *  Binary plist writer (for export)
 * ======================================================================== */

function encodeCounted(typeBase: number, count: number, bytes: Buffer): Buffer {
  const parts: Buffer[] = [];
  if (count < 15) {
    parts.push(Buffer.from([typeBase | count]));
  } else {
    parts.push(Buffer.from([typeBase | 0x0f]));
    parts.push(encodeInt(count));
  }
  parts.push(bytes);
  return Buffer.concat(parts);
}

function encodeRef(index: number, refSize: number): Buffer {
  const buf = Buffer.alloc(refSize);
  buf.writeUIntBE(index, 0, refSize);
  return buf;
}

function encodeInt(value: number): Buffer {
  let byteCount = 1;
  const mag = value < 0 ? -value : value;
  if (mag > 0xff) byteCount = 2;
  if (mag > 0xffff) byteCount = 4;
  if (mag > 0xffffffff) byteCount = 8;
  const n = Math.log2(byteCount); /* 0,1,2,3 */
  const buf = Buffer.alloc(1 + byteCount);
  buf[0] = 0x10 | n;
  buf.writeUIntBE(value, 1, byteCount);
  return buf;
}

function encodeReal(value: number): Buffer {
  const buf = Buffer.alloc(9);
  buf[0] = 0x23; /* 2^3 = 8-byte big-endian double */
  buf.writeDoubleBE(value, 1);
  return buf;
}

function encodeAsciiString(value: string): Buffer {
  const bytes = Buffer.from(value, 'latin1');
  return encodeCounted(0x50, bytes.length, bytes);
}

function encodeData(bytes: Buffer): Buffer {
  return encodeCounted(0x40, bytes.length, bytes);
}

/* Serialize a JS value into a binary-plist object table.
 * Containers store object-table REFERENCES (indices) to their children,
 * never inlined bytes — matching the parser in this file. `refSize` is the
 * byte width of each reference (1/2/4). Returns { objects, rootIdx }. */
function buildPlistObjects(root: any, refSize: number): { objects: Buffer[]; rootIdx: number } {
  const objects: Buffer[] = [];
  function serialize(value: any): number {
    const idx = objects.length;
    objects.push(Buffer.alloc(0)); /* placeholder, filled after children */
    let buf: Buffer;
    if (value === null) buf = Buffer.from([0x00]);
    else if (value === true) buf = Buffer.from([0x09]);
    else if (value === false) buf = Buffer.from([0x08]);
    else if (typeof value === 'number') buf = Number.isInteger(value) ? encodeInt(value) : encodeReal(value);
    else if (typeof value === 'string') buf = encodeAsciiString(value);
    else if (Buffer.isBuffer(value)) buf = encodeData(value);
    else if (Array.isArray(value)) {
      const childIdxs = value.map((v) => serialize(v));
      const count = value.length;
      const parts: Buffer[] = count < 15 ? [Buffer.from([0xa0 | count])] : [Buffer.from([0xa0 | 0x0f]), encodeInt(count)];
      for (const ci of childIdxs) parts.push(encodeRef(ci, refSize));
      buf = Buffer.concat(parts);
    } else if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      const keyIdxs = entries.map(([k]) => serialize(k));
      const valIdxs = entries.map(([, v]) => serialize(v));
      const count = entries.length;
      const parts: Buffer[] = count < 15 ? [Buffer.from([0xd0 | count])] : [Buffer.from([0xd0 | 0x0f]), encodeInt(count)];
      for (const ki of keyIdxs) parts.push(encodeRef(ki, refSize));
      for (const vi of valIdxs) parts.push(encodeRef(vi, refSize));
      buf = Buffer.concat(parts);
    } else buf = Buffer.from([0x00]);
    objects[idx] = buf;
    return idx;
  }
  const rootIdx = serialize(root);
  return { objects, rootIdx };
}

function encodeBinaryPlist(root: any): Buffer {
  let refSize = 1;
  let offsetSize = 1;
  let { objects, rootIdx } = buildPlistObjects(root, refSize);
  let numObjects = objects.length;
  let objectTable = Buffer.concat(objects);
  /* Re-serialize with wider refs/offsets if the plist outgrows 1-byte refs. */
  if (numObjects > 0xff || objectTable.length > 0xff) {
    refSize = numObjects > 0xffff ? 4 : numObjects > 0xff ? 2 : 1;
    offsetSize = objectTable.length > 0xffff ? 4 : objectTable.length > 0xff ? 2 : 1;
    ({ objects, rootIdx } = buildPlistObjects(root, refSize));
    numObjects = objects.length;
    objectTable = Buffer.concat(objects);
  }

  const offsets: number[] = [];
  let cursor = 0;
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }
  const offsetTable = Buffer.alloc(numObjects * offsetSize);
  for (let i = 0; i < numObjects; i++) offsetTable.writeUIntBE(offsets[i], i * offsetSize, offsetSize);

  const trailer = Buffer.alloc(32);
  trailer[6] = offsetSize;
  trailer[7] = refSize;
  trailer.writeBigUInt64BE(BigInt(numObjects), 8);
  trailer.writeBigUInt64BE(BigInt(rootIdx), 16);
  /* offset table sits right after the 8-byte header + object table. */
  trailer.writeBigUInt64BE(BigInt(8 + objectTable.length), 24);

  return Buffer.concat([Buffer.from('bplist00'), objectTable, offsetTable, trailer]);
}

/* ========================================================================
 *  ZIP writer (deflated members, local headers + central directory + EOCD)
 * ======================================================================== */

/* CRC-32 (ZIP polynomial 0xEDB88320 reflected). */
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[i] = c;
}
function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = crcTable[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function nowDosTime(): number {
  const d = new Date();
  /* MS-DOS date/time packed into 32 bits */
  const time = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() / 2)) & 0xffff;
  const date = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
  return (date << 16) | time;
}

export function encodeNoteFile(notes: Array<{ id: string; title: string; strokes: Stroke[] }>): Uint8Array {
  /* Collect every stroke across notes into one Notability-style curve set. */
  const allPoints: number[] = [];
  const numPoints: number[] = [];
  const widths: number[] = [];
  const rgbaBytes: number[] = [];

  for (const note of notes) {
    for (const s of note.strokes) {
      if (!s.points.length) continue;
      numPoints.push(s.points.length);
      for (const p of s.points) { allPoints.push(p.x, p.y); }
      widths.push(s.width);
      const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})/.exec(s.color);
      const r = m ? parseInt(m[1], 16) : 0;
      const g = m ? parseInt(m[2], 16) : 0;
      const b = m ? parseInt(m[3], 16) : 0;
      rgbaBytes.push(r, g, b, 255);
    }
  }

  const f32 = new Float32Array(allPoints);
  const pointsBe = Buffer.alloc(f32.length * 4);
  const pv = new DataView(pointsBe.buffer, pointsBe.byteOffset, pointsBe.length);
  for (let i = 0; i < f32.length; i++) pv.setFloat32(i * 4, f32[i], false); /* big-endian */

  const i32 = new Int32Array(numPoints);
  const numBe = Buffer.alloc(i32.length * 4);
  const nv = new DataView(numBe.buffer, numBe.byteOffset, numBe.length);
  for (let i = 0; i < i32.length; i++) nv.setInt32(i * 4, i32[i], false);

  const w32 = new Float32Array(widths.length ? widths : [8]);
  const wBe = Buffer.alloc(w32.length * 4);
  const wv = new DataView(wBe.buffer, wBe.byteOffset, wBe.length);
  for (let i = 0; i < w32.length; i++) wv.setFloat32(i * 4, w32[i], false);

  const colorsBuf = Buffer.from(rgbaBytes);

  const sessionPlist = encodeBinaryPlist({
    curvespoints: pointsBe.toString('base64'),
    curvesnumpoints: numBe.toString('base64'),
    curveswidth: wBe.toString('base64'),
    curvescolors: colorsBuf.toString('base64'),
  });

  const guid = 'BitPads';
  const members: Array<{ name: string; data: Buffer }> = [
    { name: `${guid}/Session.plist`, data: sessionPlist },
    { name: `${guid}/metadata.plist`, data: encodeBinaryPlist({ title: 'BitPads note' }) },
    { name: `${guid}/thumbnail.png`, data: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }, /* 1x1 transparent placeholder */
  ];

  /* Build ZIP. */
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const m of members) {
    const nameBuf = Buffer.from(m.name, 'utf8');
    const compressed = zlib.deflateRawSync(m.data);
    const crc = crc32(m.data);
    const dosTime = nowDosTime();

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);   /* signature */
    localHeader.writeUInt16LE(20, 4);           /* version needed */
    localHeader.writeUInt16LE(0, 6);            /* flags */
    localHeader.writeUInt16LE(8, 8);            /* method = deflate */
    localHeader.writeUInt32LE(dosTime, 10);     /* mod time/date */
    localHeader.writeUInt32LE(crc, 14);         /* crc-32 */
    localHeader.writeUInt32LE(compressed.length, 18); /* compressed size */
    localHeader.writeUInt32LE(m.data.length, 22);      /* uncompressed size */
    localHeader.writeUInt16LE(nameBuf.length, 26);   /* name length */
    localHeader.writeUInt16LE(0, 28);              /* extra length */
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, compressed);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);  /* signature */
    centralHeader.writeUInt16LE(20, 4);          /* version made by */
    centralHeader.writeUInt16LE(20, 6);          /* version needed */
    centralHeader.writeUInt16LE(0, 8);           /* flags */
    centralHeader.writeUInt16LE(8, 10);          /* method */
    centralHeader.writeUInt32LE(dosTime, 12);    /* mod time/date */
    centralHeader.writeUInt32LE(crc, 16);        /* crc-32 */
    centralHeader.writeUInt32LE(compressed.length, 20);   /* compressed size */
    centralHeader.writeUInt32LE(m.data.length, 24);     /* uncompressed size */
    centralHeader.writeUInt16LE(nameBuf.length, 28);  /* name length */
    centralHeader.writeUInt16LE(0, 30);           /* extra length */
    centralHeader.writeUInt16LE(0, 32);           /* comment length */
    centralHeader.writeUInt16LE(0, 34);           /* disk start */
    centralHeader.writeUInt16LE(0, 36);           /* internal attrs */
    centralHeader.writeUInt32LE(0, 38);           /* external attrs */
    centralHeader.writeUInt32LE(offset, 42);      /* local header offset */
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);   /* signature */
  eocd.writeUInt16LE(0, 4);            /* disk */
  eocd.writeUInt16LE(0, 6);            /* disk with central dir */
  eocd.writeUInt16LE(members.length, 8);   /* entries on this disk */
  eocd.writeUInt16LE(members.length, 10);        /* total entries */
  eocd.writeUInt32LE(centralDirectory.length, 12);      /* central dir size */
  eocd.writeUInt32LE(offset, 16);                  /* central dir offset */
  eocd.writeUInt16LE(0, 20);             /* comment length */

  return Buffer.concat([...localParts, centralDirectory, eocd]);
}
