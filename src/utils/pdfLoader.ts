import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { OutlineItem, SearchMatch } from '../types/margin';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type PdfLoadErrorCode = 'PASSWORD_REQUIRED' | 'INVALID_PASSWORD' | 'LOAD_ERROR';

export class PdfLoadError extends Error {
  code: PdfLoadErrorCode;
  constructor(code: PdfLoadErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface LoadedPdf {
  pdfDoc: PDFDocumentProxy;
  pageCount: number;
  outline: OutlineItem[];
}

export async function loadPdfDocument(
  data: ArrayBuffer,
  password?: string
): Promise<LoadedPdf> {
  try {
    // Always pass a copied Uint8Array so pdfjs worker transfer never detaches caller's ArrayBuffer
    const copy = new Uint8Array(data.slice(0));
    const loadingTask = pdfjsLib.getDocument({
      data: copy,
      password,
    });
    const pdfDoc = await loadingTask.promise;
    const outline = await extractOutline(pdfDoc);
    return {
      pdfDoc,
      pageCount: pdfDoc.numPages,
      outline,
    };
  } catch (err: unknown) {
    const e = err as { name?: string; code?: number; message?: string };
    if (e?.name === 'PasswordException') {
      if (e.code === 2) {
        throw new PdfLoadError('INVALID_PASSWORD', 'Incorrect password. Please try again.');
      }
      throw new PdfLoadError('PASSWORD_REQUIRED', 'This PDF is password protected.');
    }
    throw new PdfLoadError('LOAD_ERROR', e?.message || 'Unable to open this PDF file.');
  }
}

async function resolveDestPage(
  pdfDoc: PDFDocumentProxy,
  dest: string | unknown[] | null | undefined
): Promise<number | null> {
  if (!dest) return null;
  try {
    const resolved = typeof dest === 'string' ? await pdfDoc.getDestination(dest) : dest;
    if (!Array.isArray(resolved) || resolved.length === 0) return null;
    const ref = resolved[0];
    if (typeof ref === 'number') return ref + 1;
    if (ref && typeof ref === 'object') {
      const idx = await pdfDoc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return idx + 1;
    }
  } catch {
    return null;
  }
  return null;
}

async function extractOutline(pdfDoc: PDFDocumentProxy): Promise<OutlineItem[]> {
  try {
    const raw = await pdfDoc.getOutline();
    if (!raw || raw.length === 0) return [];
    const items: OutlineItem[] = [];
    const walk = async (nodes: typeof raw, depth: number) => {
      for (const node of nodes) {
        if (items.length > 200) return;
        const page = (await resolveDestPage(pdfDoc, node.dest)) ?? 1;
        items.push({
          id: `outline-${items.length}`,
          title: node.title || 'Section',
          depth: Math.min(depth, 5),
          page,
        });
        if (node.items && node.items.length > 0 && depth < 5) {
          await walk(node.items, depth + 1);
        }
      }
    };
    await walk(raw, 0);
    return items;
  } catch {
    return [];
  }
}

export interface TextLineBoxPt {
  minX: number;
  maxX: number;
  midY: number;
  height: number;
}

export async function extractPageTextLines(page: PDFPageProxy): Promise<TextLineBoxPt[]> {
  try {
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const lines: TextLineBoxPt[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
      const x = tx[4];
      const yBottom = tx[5];
      const yTop = yBottom - fontHeight;
      const width = item.width || item.str.length * fontHeight * 0.5;
      lines.push({
        minX: x,
        maxX: x + width,
        midY: yTop + fontHeight / 2,
        height: fontHeight,
      });
    }
    return lines;
  } catch {
    return [];
  }
}

export async function searchPdfDocument(
  pdfDoc: PDFDocumentProxy,
  query: string,
  signal?: AbortSignal
): Promise<SearchMatch[]> {
  const term = query.trim().toLowerCase();
  if (!term) return [];

  const matches: SearchMatch[] = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    if (signal?.aborted) return [];
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue;
      const str = item.str;
      const lower = str.toLowerCase();
      let idx = lower.indexOf(term);
      while (idx !== -1) {
        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height) || 12;
        const totalWidth = item.width || str.length * fontHeight * 0.5;
        const startRatio = str.length > 0 ? idx / str.length : 0;
        const lenRatio = str.length > 0 ? term.length / str.length : 1;

        const x = tx[4] + totalWidth * startRatio;
        const width = Math.max(8, totalWidth * lenRatio);
        const yTop = tx[5] - fontHeight * 0.92;
        const height = fontHeight * 1.15;

        matches.push({
          id: `match-${pageNum}-${matches.length}`,
          page: pageNum,
          text: str.slice(idx, idx + term.length),
          rect: {
            x: Math.max(0, Math.min(1, x / viewport.width)),
            y: Math.max(0, Math.min(1, yTop / viewport.height)),
            width: Math.max(0.01, Math.min(1, width / viewport.width)),
            height: Math.max(0.01, Math.min(1, height / viewport.height)),
          },
        });
        if (matches.length >= 500) return matches;
        idx = lower.indexOf(term, idx + term.length);
      }
    }
  }
  return matches;
}
