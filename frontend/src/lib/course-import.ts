import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;
const MAX_PAGES = 80;

/** Convert neutral PDF ink and paper to a dark-page equivalent, while keeping colored artwork intact. */
function darkenPdfPage(canvas: HTMLCanvasElement): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    const red = pixels[i];
    const green = pixels[i + 1];
    const blue = pixels[i + 2];
    if (Math.max(red, green, blue) - Math.min(red, green, blue) <= 28) {
      pixels[i] = 255 - red;
      pixels[i + 1] = 255 - green;
      pixels[i + 2] = 255 - blue;
    }
  }
  context.putImageData(image, 0, 0);
}

export type ImportedCourseFile = {
  dataUrl: string;
  pageBackgrounds: string[];
};

function canvasPage(lines: string[]): string {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  context.fillStyle = '#172033';
  context.font = '16px Arial, sans-serif';
  const lineHeight = 23;
  let y = 54;
  for (const sourceLine of lines) {
    const words = sourceLine.split(/\s+/);
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > PAGE_WIDTH - 96) {
        context.fillText(line, 48, y);
        y += lineHeight;
        line = word;
      } else line = next;
      if (y > PAGE_HEIGHT - 52) break;
    }
    if (line && y <= PAGE_HEIGHT - 52) {
      context.fillText(line, 48, y);
      y += lineHeight;
    }
  }
  return canvas.toDataURL('image/jpeg', 0.88);
}

function textPages(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (line.length <= 88) lines.push(line);
    else for (let i = 0; i < line.length; i += 88) lines.push(line.slice(i, i + 88));
  }
  const perPage = 43;
  const pages: string[] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += perPage) {
    if (pages.length >= MAX_PAGES) break;
    pages.push(canvasPage(lines.slice(i, i + perPage)));
  }
  return pages;
}

async function imagePage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
  const scale = Math.min((PAGE_WIDTH - 64) / bitmap.width, (PAGE_HEIGHT - 64) / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (PAGE_WIDTH - width) / 2, (PAGE_HEIGHT - height) / 2, width, height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.9);
}

async function spreadsheetPages(file: File): Promise<string[]> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const workbookXml = zip.file('xl/workbook.xml');
  const relationshipsXml = zip.file('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !relationshipsXml) throw new Error('This spreadsheet is missing its workbook index.');
  const [workbookText, relationshipsText, sharedText] = await Promise.all([
    workbookXml.async('text'), relationshipsXml.async('text'), zip.file('xl/sharedStrings.xml')?.async('text') ?? Promise.resolve(''),
  ]);
  const parser = new DOMParser();
  const workbook = parser.parseFromString(workbookText, 'application/xml');
  const relationships = parser.parseFromString(relationshipsText, 'application/xml');
  const shared = sharedText ? parser.parseFromString(sharedText, 'application/xml') : null;
  const sharedStrings = shared ? Array.from(shared.getElementsByTagName('si')).map((item) =>
    Array.from(item.getElementsByTagName('t')).map((node) => node.textContent ?? '').join(''),
  ) : [];
  const relationTargets = new Map(Array.from(relationships.getElementsByTagName('Relationship')).map((node) => [
    node.getAttribute('Id') ?? '', node.getAttribute('Target') ?? '',
  ]));
  const sheets = Array.from(workbook.getElementsByTagName('sheet'));
  const pages: string[] = [];
  for (const sheet of sheets) {
    if (pages.length >= MAX_PAGES) break;
    const name = sheet.getAttribute('name') ?? 'Sheet';
    const relationId = sheet.getAttribute('r:id') ?? sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? '';
    const target = relationTargets.get(relationId);
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const sheetFile = zip.file(path.replace(/^xl\/\.\.\//, ''));
    if (!sheetFile) continue;
    const xml = parser.parseFromString(await sheetFile.async('text'), 'application/xml');
    const rows = Array.from(xml.getElementsByTagName('row')).map((row) =>
      Array.from(row.getElementsByTagName('c')).map((cell) => {
        const type = cell.getAttribute('t');
        const value = cell.getElementsByTagName('v')[0]?.textContent ?? '';
        if (type === 's') return sharedStrings[Number(value)] ?? '';
        if (type === 'inlineStr') return Array.from(cell.getElementsByTagName('t')).map((node) => node.textContent ?? '').join('');
        return value;
      }).join('  | '),
    );
    for (let offset = 0; offset < rows.length && pages.length < MAX_PAGES; offset += 42) {
      pages.push(canvasPage([name, ...rows.slice(offset, offset + 42)]));
    }
  }
  return pages;
}

export async function importCourseFile(file: File): Promise<ImportedCourseFile> {
  if (file.size > 8 * 1024 * 1024) throw new Error('This file is over the 8 MB import limit.');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read file.'));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  let pageBackgrounds: string[];

  if (ext === 'pdf') {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    if (pdf.numPages > MAX_PAGES) throw new Error(`PDFs are limited to ${MAX_PAGES} pages per notebook.`);
    pageBackgrounds = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1.25, 1200 / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
      darkenPdfPage(canvas);
      pageBackgrounds.push(canvas.toDataURL('image/jpeg', 0.88));
      canvas.width = 0;
      canvas.height = 0;
    }
  } else if (file.type.startsWith('image/') || ['svg'].includes(ext)) {
    pageBackgrounds = [await imagePage(file)];
  } else if (['txt', 'md', 'csv', 'rtf', 'html', 'htm'].includes(ext)) {
    let text = await file.text();
    if (ext === 'html' || ext === 'htm') text = new DOMParser().parseFromString(text, 'text/html').body.innerText;
    if (ext === 'rtf') text = text.replace(/\\par\b/g, '\n').replace(/\\'[0-9a-f]{2}/gi, ' ').replace(/\\[a-z]+-?\d* ?|[{}]/gi, '');
    pageBackgrounds = textPages(text);
  } else if (['docx'].includes(ext)) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    pageBackgrounds = textPages(result.value);
  } else if (ext === 'xlsx') {
    pageBackgrounds = await spreadsheetPages(file);
  } else if (ext === 'pptx') {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const slideNames = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]));
    if (slideNames.length > MAX_PAGES) throw new Error(`Presentations are limited to ${MAX_PAGES} slides.`);
    pageBackgrounds = await Promise.all(slideNames.map(async (name) => {
      const xml = await zip.files[name].async('text');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      return canvasPage(Array.from(doc.getElementsByTagName('a:t')).map((node) => node.textContent ?? ''));
    }));
  } else {
    throw new Error('Supported page formats: PDF, images, TXT, Markdown, CSV, RTF, HTML, DOCX, XLSX, and PPTX. Legacy DOC, PPT, and XLS files need to be saved in a newer format first.');
  }

  if (pageBackgrounds.length === 0) pageBackgrounds = [canvasPage(['This file did not contain a readable page.'])];
  return { dataUrl, pageBackgrounds };
}
