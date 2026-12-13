import { PDFDocument, StandardFonts, rgb, PDFPage } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { loadPdfDocument } from '../../lib/pdf-renderer';
import { sanitizeWinAnsi, wrapTextToLines } from '../../lib/office-utils';

export type CompareMode = 'both' | 'text' | 'visual';
export type CompareSensitivity = 'normal' | 'strict';

export interface CompareOptions {
  mode: CompareMode;
  sensitivity: CompareSensitivity;
}

export interface PageDiffSummary {
  pageNumber: number;
  addedLines: string[];
  removedLines: string[];
  similarityPercent: number;
  pixelDiffPercent?: number;
  diffImageJpg?: Uint8Array;
}

export interface PdfComparisonResult {
  pagesCompared: number;
  overallSimilarityPercent: number;
  changedPagesCount: number;
  pageDiffs: PageDiffSummary[];
}

export function comparePageTexts(textA: string, textB: string): {
  addedLines: string[];
  removedLines: string[];
  similarityPercent: number;
} {
  const splitNorm = (t: string) =>
    t
      .split(/\r?\n|(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

  const linesA = splitNorm(textA);
  const linesB = splitNorm(textB);

  const setA = new Set(linesA);
  const setB = new Set(linesB);

  const removedLines = linesA.filter((l) => !setB.has(l));
  const addedLines = linesB.filter((l) => !setA.has(l));

  if (linesA.length === 0 && linesB.length === 0) {
    return { addedLines: [], removedLines: [], similarityPercent: 100 };
  }

  const totalUnique = new Set([...linesA, ...linesB]).size;
  const sharedCount = linesA.filter((l) => setB.has(l)).length;
  const similarityPercent = Math.round((sharedCount / Math.max(1, totalUnique)) * 100);

  return { addedLines, removedLines, similarityPercent };
}

async function computeVisualDiffCanvas(
  pageA: any | null,
  pageB: any | null,
  threshold: number
): Promise<{ pixelDiffPercent: number; diffImageJpg: Uint8Array }> {
  const scale = 1.0;
  const vpA = pageA ? pageA.getViewport({ scale }) : null;
  const vpB = pageB ? pageB.getViewport({ scale }) : null;
  const width = Math.max(vpA?.width || 0, vpB?.width || 0, 100);
  const height = Math.max(vpA?.height || 0, vpB?.height || 0, 100);

  const renderToCtx = async (page: any | null, vp: any) => {
    const c = document.createElement('canvas');
    c.width = Math.round(width);
    c.height = Math.round(height);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    if (page && vp) {
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
    }
    return ctx.getImageData(0, 0, c.width, c.height);
  };

  const imgA = await renderToCtx(pageA, vpA);
  const imgB = await renderToCtx(pageB, vpB);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = imgA.width;
  outCanvas.height = imgA.height;
  const outCtx = outCanvas.getContext('2d')!;
  const outData = outCtx.createImageData(imgA.width, imgA.height);

  const totalPixels = imgA.width * imgA.height;
  let changedPixels = 0;

  for (let i = 0; i < imgA.data.length; i += 4) {
    const dr = Math.abs(imgA.data[i] - imgB.data[i]);
    const dg = Math.abs(imgA.data[i + 1] - imgB.data[i + 1]);
    const db = Math.abs(imgA.data[i + 2] - imgB.data[i + 2]);

    if (dr + dg + db > threshold) {
      changedPixels++;
      outData.data[i] = 225;
      outData.data[i + 1] = 29;
      outData.data[i + 2] = 72; // Highlight diff in rose-red
      outData.data[i + 3] = 255;
    } else {
      // Muted grayscale background for unchanged pixels
      const gray = Math.round((imgB.data[i] + imgB.data[i + 1] + imgB.data[i + 2]) / 3);
      const faded = Math.min(255, Math.round(gray * 0.4 + 150));
      outData.data[i] = faded;
      outData.data[i + 1] = faded;
      outData.data[i + 2] = faded;
      outData.data[i + 3] = 255;
    }
  }

  outCtx.putImageData(outData, 0, 0);
  const dataUrl = outCanvas.toDataURL('image/jpeg', 0.85);
  const b64 = dataUrl.split(',')[1];
  const diffImageJpg = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const pixelDiffPercent = Math.round((changedPixels / Math.max(1, totalPixels)) * 1000) / 10;

  return { pixelDiffPercent, diffImageJpg };
}

/**
 * Compares two PDF buffers and generates a detailed Comparison Diff Report PDF.
 */
export async function comparePdfBuffers(
  bufferA: ArrayBuffer | ArrayBufferLike,
  bufferB: ArrayBuffer | ArrayBufferLike,
  fileNameA: string,
  fileNameB: string,
  options: Partial<CompareOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<{ reportBytes: Uint8Array; summary: PdfComparisonResult }> {
  const mode = options.mode || 'both';
  const sensitivity = options.sensitivity || 'normal';
  const pixelThreshold = sensitivity === 'strict' ? 25 : 65;

  onProgress?.(10, 'Loading both PDF documents...');
  const docA = await loadPdfDocument(bufferA as ArrayBuffer);
  const docB = await loadPdfDocument(bufferB as ArrayBuffer);

  const maxPages = Math.max(docA.numPages, docB.numPages);
  const pageDiffs: PageDiffSummary[] = [];

  for (let i = 1; i <= maxPages; i++) {
    onProgress?.(
      15 + Math.round((i / maxPages) * 65),
      `Comparing page ${i} of ${maxPages}...`
    );

    const pageA = i <= docA.numPages ? await docA.getPage(i) : null;
    const pageB = i <= docB.numPages ? await docB.getPage(i) : null;

    const getText = async (p: any | null) => {
      if (!p) return '';
      const content = await p.getTextContent();
      return (content.items as any[])
        .map((it) => (it.str !== undefined ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    };

    const textA = await getText(pageA);
    const textB = await getText(pageB);
    const textDiff = comparePageTexts(textA, textB);

    let pixelDiffPercent: number | undefined;
    let diffImageJpg: Uint8Array | undefined;

    if (mode !== 'text' && typeof document !== 'undefined') {
      const vis = await computeVisualDiffCanvas(pageA, pageB, pixelThreshold);
      pixelDiffPercent = vis.pixelDiffPercent;
      diffImageJpg = vis.diffImageJpg;
    }

    const effectiveSimilarity =
      mode === 'visual' && pixelDiffPercent !== undefined
        ? Math.max(0, Math.round(100 - pixelDiffPercent))
        : textDiff.similarityPercent;

    pageDiffs.push({
      pageNumber: i,
      addedLines: textDiff.addedLines,
      removedLines: textDiff.removedLines,
      similarityPercent: effectiveSimilarity,
      pixelDiffPercent,
      diffImageJpg,
    });
  }

  const overallSimilarityPercent = Math.round(
    pageDiffs.reduce((acc, p) => acc + p.similarityPercent, 0) / Math.max(1, pageDiffs.length)
  );
  const changedPagesCount = pageDiffs.filter(
    (p) =>
      p.addedLines.length > 0 ||
      p.removedLines.length > 0 ||
      (p.pixelDiffPercent !== undefined && p.pixelDiffPercent > 0.2)
  ).length;

  onProgress?.(85, 'Generating visual & structural comparison report PDF...');
  const reportDoc = await PDFDocument.create();
  const font = await reportDoc.embedFont(StandardFonts.Helvetica);
  const bold = await reportDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 46;
  let page: PDFPage = reportDoc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = reportDoc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };

  // Report Header
  page.drawText('PDF-Doc — Document Comparison Report', {
    x: margin,
    y,
    size: 16,
    font: bold,
    color: rgb(0.85, 0.22, 0.21),
  });
  y -= 22;
  page.drawText(
    sanitizeWinAnsi(`Base (A): ${fileNameA}  vs  Revised (B): ${fileNameB}`),
    { x: margin, y, size: 9.5, font, color: rgb(0.35, 0.4, 0.48) }
  );
  y -= 24;

  // Overview box
  page.drawRectangle({
    x: margin,
    y: y - 42,
    width: pageW - margin * 2,
    height: 44,
    color: rgb(0.97, 0.98, 0.99),
    borderColor: rgb(0.86, 0.89, 0.94),
    borderWidth: 1,
  });
  page.drawText(
    `Pages Compared: ${maxPages}   |   Changed Pages: ${changedPagesCount}   |   Overall Similarity: ${overallSimilarityPercent}%`,
    { x: margin + 12, y: y - 26, size: 9.5, font: bold, color: rgb(0.1, 0.14, 0.2) }
  );
  y -= 62;

  for (const pd of pageDiffs) {
    ensureSpace(80);
    const hasChanges =
      pd.addedLines.length > 0 ||
      pd.removedLines.length > 0 ||
      (pd.pixelDiffPercent !== undefined && pd.pixelDiffPercent > 0.2);

    const pixelLabel =
      pd.pixelDiffPercent !== undefined ? `  |  Pixel Diff: ${pd.pixelDiffPercent}%` : '';

    page.drawText(
      `Page ${pd.pageNumber} — ${hasChanges ? 'Modified' : 'Identical'} (Similarity: ${pd.similarityPercent}%${pixelLabel})`,
      {
        x: margin,
        y,
        size: 11,
        font: bold,
        color: hasChanges ? rgb(0.75, 0.12, 0.22) : rgb(0.08, 0.5, 0.3),
      }
    );
    y -= 16;

    if (mode !== 'visual') {
      for (const rem of pd.removedLines.slice(0, 8)) {
        const lines = wrapTextToLines(`- ${rem}`, font, 8.5, pageW - margin * 2 - 12);
        for (const ln of lines) {
          ensureSpace(14);
          page.drawText(ln, { x: margin + 8, y, size: 8.5, font, color: rgb(0.75, 0.15, 0.18) });
          y -= 12;
        }
      }
      for (const add of pd.addedLines.slice(0, 8)) {
        const lines = wrapTextToLines(`+ ${add}`, font, 8.5, pageW - margin * 2 - 12);
        for (const ln of lines) {
          ensureSpace(14);
          page.drawText(ln, { x: margin + 8, y, size: 8.5, font, color: rgb(0.08, 0.48, 0.25) });
          y -= 12;
        }
      }
      if (pd.addedLines.length === 0 && pd.removedLines.length === 0) {
        ensureSpace(14);
        page.drawText('No textual differences detected on this page.', {
          x: margin + 8,
          y,
          size: 8.5,
          font,
          color: rgb(0.45, 0.5, 0.58),
        });
        y -= 14;
      }
    }

    if (pd.diffImageJpg) {
      try {
        const embedded = await reportDoc.embedJpg(pd.diffImageJpg);
        const maxW = pageW - margin * 2;
        const scale = Math.min(maxW / embedded.width, 240 / embedded.height);
        const w = embedded.width * scale;
        const h = embedded.height * scale;
        ensureSpace(h + 18);
        page.drawImage(embedded, { x: margin, y: y - h, width: w, height: h });
        y -= h + 14;
      } catch {
        // Ignore image failure
      }
    }

    y -= 10;
  }

  onProgress?.(96, 'Finalizing comparison report...');
  const reportBytes = await reportDoc.save();
  return {
    reportBytes,
    summary: {
      pagesCompared: maxPages,
      overallSimilarityPercent,
      changedPagesCount,
      pageDiffs,
    },
  };
}

export async function executeComparePdf(
  files: File[],
  options: CompareOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length < 2) {
    throw new Error('Please upload 2 PDF files to compare');
  }

  const [fileA, fileB] = files;
  onProgress({ percentage: 5, message: 'Reading uploaded documents...' });
  const [bufA, bufB] = await Promise.all([
    readFileAsArrayBuffer(fileA),
    readFileAsArrayBuffer(fileB),
  ]);

  const { reportBytes } = await comparePdfBuffers(
    bufA,
    bufB,
    fileA.name,
    fileB.name,
    options,
    (pct, msg) => onProgress({ percentage: pct, message: msg })
  );

  const blob = new Blob([reportBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Comparison report ready!' });

  return {
    blob,
    filename: `${fileA.name.replace(/\.[^/.]+$/, '')}_vs_${fileB.name.replace(/\.[^/.]+$/, '')}_diff.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: fileA.size + fileB.size,
      outputSize: blob.size,
    },
  };
}
