/* frontend/src/lib/pdf-export.ts — Zero-dependency multi-page JPEG-to-PDF builder (A4). */

function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function buildPdfFromPageCanvases(pages: HTMLCanvasElement[]): Blob {
  // A4 in PDF points (72 pt/in): 595.28 x 841.89
  const pdfW = 595.28;
  const pdfH = 841.89;
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLength += b.length;
  };
  const pushText = (s: string) => pushBytes(enc.encode(s));

  pushText('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageObjIds: number[] = [];
  let nextId = 3; // 1 = Catalog, 2 = Pages

  const pageEntries = pages.map((canvas) => {
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpegBytes = base64ToBytes(jpegUrl.split(',')[1] || '');
    const imgId = nextId++;
    const contentId = nextId++;
    const pageId = nextId++;
    pageObjIds.push(pageId);
    return { width: canvas.width, height: canvas.height, jpegBytes, imgId, contentId, pageId };
  });

  // Object 1: Catalog
  offsets[1] = byteLength;
  pushText('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages
  offsets[2] = byteLength;
  pushText(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`);

  for (const p of pageEntries) {
    // Image XObject
    offsets[p.imgId] = byteLength;
    pushText(
      `${p.imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(p.jpegBytes);
    pushText('\nendstream\nendobj\n');

    // Content stream
    const stream = `q\n${pdfW.toFixed(2)} 0 0 ${pdfH.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
    offsets[p.contentId] = byteLength;
    pushText(`${p.contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`);

    // Page object
    offsets[p.pageId] = byteLength;
    pushText(
      `${p.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfW.toFixed(2)} ${pdfH.toFixed(2)}] /Resources << /XObject << /Im0 ${p.imgId} 0 R >> >> /Contents ${p.contentId} 0 R >>\nendobj\n`,
    );
  }

  const xrefPos = byteLength;
  const totalObjs = nextId;
  pushText(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let i = 1; i < totalObjs; i++) {
    const off = String(offsets[i] ?? 0).padStart(10, '0');
    pushText(`${off} 00000 n \n`);
  }
  pushText(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const blobParts: BlobPart[] = chunks.map((chunk) => {
    const copy = new Uint8Array(chunk.length);
    copy.set(chunk);
    return copy.buffer;
  });
  return new Blob(blobParts, { type: 'application/pdf' });
}
