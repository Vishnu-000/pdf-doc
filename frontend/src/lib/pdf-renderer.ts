import * as pdfjsLib from 'pdfjs-dist';

// Configure the worker from the public folder in browser environments
if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
}

export async function getPdfjsLib(): Promise<typeof pdfjsLib> {
  if (typeof window === 'undefined') {
    return (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as typeof pdfjsLib;
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  return pdfjsLib;
}

export interface RenderedPageThumbnail {
  pageIndex: number;
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Loads a PDF document from an ArrayBuffer
 */
export async function loadPdfDocument(arrayBuffer: ArrayBuffer, password?: string) {
  const lib = await getPdfjsLib();
  const loadingTask = lib.getDocument({
    data: new Uint8Array(arrayBuffer).slice(),
    password,
    cMapUrl: typeof window !== 'undefined' ? 'https://unpkg.com/pdfjs-dist/cmaps/' : undefined,
    cMapPacked: typeof window !== 'undefined' ? true : undefined,
  });
  return await loadingTask.promise;
}

/**
 * Gets total page count of a PDF from an ArrayBuffer
 */
export async function getPdfPageCount(arrayBuffer: ArrayBuffer): Promise<number> {
  const doc = await loadPdfDocument(arrayBuffer);
  return doc.numPages;
}

/**
 * Renders a specific page of a PDF document to a high-quality Data URL (or thumbnail)
 * @param doc The loaded PDFDocumentProxy
 * @param pageNumber 1-based page number
 * @param scale Render scale (e.g. 0.4 for thumbnail, 1.5 - 2.0 for high-res export)
 * @param imageFormat 'image/jpeg' or 'image/png'
 * @param quality Quality (0.0 to 1.0)
 */
export async function renderPdfPageToDataUrl(
  doc: any,
  pageNumber: number,
  scale: number = 0.5,
  imageFormat: string = 'image/jpeg',
  quality: number = 0.85
): Promise<{ dataUrl: string; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Failed to get 2D canvas context');
  }

  canvas.width = viewport.width;
  canvas.height = viewport.height;

  // Fill white background for JPEGs
  if (imageFormat === 'image/jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  const renderContext = {
    canvasContext: context,
    viewport: viewport,
  };

  await page.render(renderContext).promise;

  const dataUrl = canvas.toDataURL(imageFormat, quality);
  return {
    dataUrl,
    width: viewport.width,
    height: viewport.height,
  };
}

/**
 * Render all page thumbnails of a PDF document
 */
export async function renderAllThumbnails(
  arrayBuffer: ArrayBuffer,
  scale: number = 0.35,
  onProgress?: (current: number, total: number) => void
): Promise<RenderedPageThumbnail[]> {
  const doc = await loadPdfDocument(arrayBuffer);
  const total = doc.numPages;
  const thumbnails: RenderedPageThumbnail[] = [];

  for (let i = 1; i <= total; i++) {
    const { dataUrl, width, height } = await renderPdfPageToDataUrl(
      doc,
      i,
      scale,
      'image/jpeg',
      0.8
    );
    thumbnails.push({
      pageIndex: i - 1, // 0-based
      dataUrl,
      width,
      height,
    });
    if (onProgress) {
      onProgress(i, total);
    }
  }

  return thumbnails;
}

/**
 * Extracts layout-aware textual content page by page from a PDF,
 * preserving line breaks, headings, bullet lists, and paragraph gaps.
 */
export async function extractPdfText(
  arrayBuffer: ArrayBuffer,
  onProgress?: (current: number, total: number) => void
): Promise<{ pageNumber: number; text: string }[]> {
  const doc = await loadPdfDocument(arrayBuffer);
  const total = doc.numPages;
  const pages: { pageNumber: number; text: string }[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();

    const buckets: { y: number; size: number; items: { x: number; str: string }[] }[] = [];
    for (const raw of content.items as any[]) {
      const str = (raw.str !== undefined ? String(raw.str) : '');
      if (!str.trim()) continue;
      const x = raw.transform?.[4] ?? 0;
      const y = raw.transform?.[5] ?? 0;
      const size = Math.max(6, Math.abs(raw.transform?.[0] ?? raw.height ?? 11));

      let bucket = buckets.find((b) => Math.abs(b.y - y) <= Math.max(3, size * 0.45));
      if (!bucket) {
        bucket = { y, size, items: [] };
        buckets.push(bucket);
      }
      bucket.items.push({ x, str });
    }

    // Sort top-to-bottom (higher PDF Y is higher on page)
    buckets.sort((a, b) => b.y - a.y);

    const lines: string[] = [];
    let prevY: number | null = null;
    for (const b of buckets) {
      b.items.sort((a, c) => a.x - c.x);
      const lineText = b.items.map((it) => it.str).join(' ').replace(/[ \t]+/g, ' ').trim();
      if (!lineText) continue;

      if (prevY !== null && Math.abs(prevY - b.y) > b.size * 1.85) {
        lines.push('');
      }
      lines.push(lineText);
      prevY = b.y;
    }

    const pageText = lines.join('\n').trim();
    pages.push({ pageNumber: i, text: pageText });
    if (onProgress) {
      onProgress(i, total);
    }
  }

  return pages;
}
