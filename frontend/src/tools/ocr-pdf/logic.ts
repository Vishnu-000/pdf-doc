import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { loadPdfDocument } from '../../lib/pdf-renderer';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { sanitizeWinAnsi } from '../../lib/office-utils';

export type OcrLanguage = 'eng' | 'spa' | 'fra' | 'deu' | 'por';
export type OcrOutputFormat = 'searchable-pdf' | 'text';

export interface OcrOptions {
  language: OcrLanguage;
  outputFormat: OcrOutputFormat;
  enhanceContrast: boolean;
}

interface RecognizedWord {
  text: string;
  x: number; // PDF points from left
  y: number; // PDF points from bottom
  size: number;
}

interface OcrPageResult {
  pageNumber: number;
  width: number;
  height: number;
  text: string;
  words: RecognizedWord[];
  renderedJpgBytes?: Uint8Array;
  usedEmbeddedText: boolean;
}

async function loadTesseractGlobal(): Promise<any | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const win = window as any;
  if (win.Tesseract) return win.Tesseract;

  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.onload = () => resolve(win.Tesseract || null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });
}

function applyContrastThreshold(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const boosted = lum < 145 ? Math.max(0, lum * 0.6) : Math.min(255, lum * 1.15 + 18);
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Runs OCR / text extraction across all pages of a PDF buffer.
 */
export async function processOcrPdfBuffer(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  options: Partial<OcrOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<{ bytes: Uint8Array; mimeType: string; extension: string; extractedText: string }> {
  const language = options.language || 'eng';
  const outputFormat = options.outputFormat || 'searchable-pdf';
  const enhanceContrast = options.enhanceContrast ?? true;

  onProgress?.(10, 'Loading PDF pages...');
  const bytes = new Uint8Array(pdfBuffer);
  const pdfDoc = await loadPdfDocument(pdfBuffer as ArrayBuffer);
  const totalPages = pdfDoc.numPages;

  const pageResults: OcrPageResult[] = [];
  let tesseractWorker: any = null;

  try {
    for (let i = 1; i <= totalPages; i++) {
      onProgress?.(
        15 + Math.round(((i - 1) / totalPages) * 65),
        `Scanning page ${i} of ${totalPages}...`
      );

      const page = await pdfDoc.getPage(i);
      const origViewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      const embeddedWords: RecognizedWord[] = [];
      let embeddedText = '';
      for (const item of textContent.items as any[]) {
        const str = (item.str || '').trim();
        if (!str) continue;
        embeddedText += (embeddedText ? ' ' : '') + str;
        embeddedWords.push({
          text: str,
          x: item.transform?.[4] ?? 40,
          y: item.transform?.[5] ?? origViewport.height - 50,
          size: Math.max(6, Math.abs(item.transform?.[0] ?? item.height ?? 10)),
        });
      }

      if (embeddedText.length >= 20 || typeof document === 'undefined') {
        pageResults.push({
          pageNumber: i,
          width: origViewport.width,
          height: origViewport.height,
          text: embeddedText,
          words: embeddedWords,
          usedEmbeddedText: true,
        });
        continue;
      }

      // Scanned page: render to canvas for OCR
      const scale = 2.0;
      const hiViewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      canvas.width = hiViewport.width;
      canvas.height = hiViewport.height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: hiViewport } as any).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const b64 = dataUrl.split(',')[1];
      const renderedJpgBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

      if (enhanceContrast) {
        applyContrastThreshold(ctx, canvas.width, canvas.height);
      }

      let ocrText = '';
      const ocrWords: RecognizedWord[] = [];

      const Tesseract = await loadTesseractGlobal();
      if (Tesseract) {
        if (!tesseractWorker) {
          onProgress?.(20 + Math.round(((i - 1) / totalPages) * 65), `Initializing OCR engine (${language})...`);
          tesseractWorker = await Tesseract.createWorker(language);
        }
        onProgress?.(25 + Math.round(((i - 1) / totalPages) * 65), `Recognizing text on page ${i}...`);
        const res = await tesseractWorker.recognize(canvas);
        ocrText = (res?.data?.text || '').trim();
        for (const w of res?.data?.words || []) {
          const wText = (w.text || '').trim();
          if (!wText || !w.bbox) continue;
          const pdfX = w.bbox.x0 / scale;
          const pdfY = origViewport.height - w.bbox.y1 / scale;
          const wordH = Math.max(6, (w.bbox.y1 - w.bbox.y0) / scale);
          ocrWords.push({ text: wText, x: pdfX, y: pdfY, size: wordH });
        }
      }

      pageResults.push({
        pageNumber: i,
        width: origViewport.width,
        height: origViewport.height,
        text: ocrText || embeddedText,
        words: ocrWords.length > 0 ? ocrWords : embeddedWords,
        renderedJpgBytes,
        usedEmbeddedText: false,
      });
    }
  } finally {
    if (tesseractWorker && typeof tesseractWorker.terminate === 'function') {
      await tesseractWorker.terminate().catch(() => {});
    }
  }

  const combinedText = pageResults
    .map((p) => `=== Page ${p.pageNumber} ===\n${p.text || '(No text detected)'}`)
    .join('\n\n');

  if (outputFormat === 'text') {
    onProgress?.(95, 'Packaging extracted text...');
    return {
      bytes: new TextEncoder().encode(combinedText),
      mimeType: 'text/plain;charset=utf-8',
      extension: 'txt',
      extractedText: combinedText,
    };
  }

  // Build searchable PDF
  onProgress?.(88, 'Embedding invisible searchable text layer...');
  const outDoc = await PDFDocument.create();
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await outDoc.embedFont(StandardFonts.Helvetica);

  for (let i = 0; i < pageResults.length; i++) {
    const pr = pageResults[i];
    if (pr.usedEmbeddedText && i < srcDoc.getPageCount()) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
    } else {
      const page = outDoc.addPage([pr.width, pr.height]);
      if (pr.renderedJpgBytes) {
        const embeddedImg = await outDoc.embedJpg(pr.renderedJpgBytes);
        page.drawImage(embeddedImg, { x: 0, y: 0, width: pr.width, height: pr.height });
      }
      for (const word of pr.words) {
        const safeWord = sanitizeWinAnsi(word.text);
        if (!safeWord) continue;
        page.drawText(safeWord, {
          x: Math.max(0, Math.min(pr.width - 10, word.x)),
          y: Math.max(0, Math.min(pr.height - 6, word.y)),
          size: Math.min(48, Math.max(6, word.size)),
          font,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      }
    }
  }

  const outBytes = await outDoc.save();
  onProgress?.(98, 'Finalizing searchable PDF...');
  return {
    bytes: outBytes,
    mimeType: 'application/pdf',
    extension: 'pdf',
    extractedText: combinedText,
  };
}

export async function executeOcrPdf(
  files: File[],
  options: OcrOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PDF file for OCR processing');
  }

  const file = files[0];
  onProgress({ percentage: 10, message: 'Reading document...' });
  const buffer = await readFileAsArrayBuffer(file);

  const res = await processOcrPdfBuffer(buffer, options, (pct, msg) => {
    onProgress({ percentage: pct, message: msg });
  });

  const blob = new Blob([res.bytes as BlobPart], { type: res.mimeType });
  onProgress({ percentage: 100, message: 'OCR processing complete!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}_ocr.${res.extension}`,
    mimeType: res.mimeType,
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
