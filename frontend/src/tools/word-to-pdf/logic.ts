import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb, PDFPage, PDFFont } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import {
  parseXml,
  findChild,
  findDescendants,
  collectText,
  wrapTextToLines,
  sanitizeWinAnsi,
  XmlNode,
} from '../../lib/office-utils';

export interface WordToPdfOptions {
  pageSize: 'a4' | 'letter';
  margin: 'normal' | 'narrow' | 'wide';
  fontSize: number;
}

interface ParsedParagraph {
  type: 'paragraph';
  text: string;
  headingLevel: 0 | 1 | 2 | 3;
  isBold: boolean;
  isItalic: boolean;
  isListItem: boolean;
  imageRelIds: string[];
}

interface ParsedTable {
  type: 'table';
  rows: string[][];
}

type DocElement = ParsedParagraph | ParsedTable;

const PAGE_DIMENSIONS: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGINS: Record<'normal' | 'narrow' | 'wide', number> = {
  narrow: 36,
  normal: 54,
  wide: 72,
};

function isZipSignature(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

function extractLegacyDocText(bytes: Uint8Array): string[] {
  // Extract readable ASCII text runs (>= 6 printable chars) from binary .doc
  const runs: string[] = [];
  let current = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13) {
      current += String.fromCharCode(b);
    } else {
      if (current.trim().length >= 6) {
        runs.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 6) runs.push(current.trim());

  const filtered = runs.filter(
    (r) => !/^(Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|1Table|0Table|Microsoft Word)/i.test(r)
  );
  return filtered.length > 0 ? filtered : ['Unable to extract structured text from this legacy binary .doc file. Save as .docx for full formatting.'];
}

function parseDocxXml(documentXml: string): DocElement[] {
  const root = parseXml(documentXml);
  const body = findChild(root, 'body') ?? findDescendants(root, 'body')[0] ?? root;
  const elements: DocElement[] = [];

  for (const child of body.children) {
    if (child.localName === 'p') {
      const pPr = findChild(child, 'pPr');
      const pStyle = pPr ? findChild(pPr, 'pStyle') : undefined;
      const styleVal = (pStyle?.attrs['val'] || pStyle?.attrs['w:val'] || '').toLowerCase();

      let headingLevel: 0 | 1 | 2 | 3 = 0;
      if (styleVal.includes('title') || styleVal === 'heading1' || styleVal === '1') headingLevel = 1;
      else if (styleVal === 'heading2' || styleVal === '2') headingLevel = 2;
      else if (styleVal === 'heading3' || styleVal === '3') headingLevel = 3;

      const isListItem = Boolean(pPr && findChild(pPr, 'numPr'));

      const runs = findDescendants(child, 'r');
      let text = '';
      let boldRuns = 0;
      let italicRuns = 0;
      let nonEmptyRuns = 0;

      for (const r of runs) {
        const rPr = findChild(r, 'rPr');
        const hasBold = Boolean(rPr && findChild(rPr, 'b'));
        const hasItalic = Boolean(rPr && findChild(rPr, 'i'));

        let runText = '';
        for (const rc of r.children) {
          if (rc.localName === 't') runText += collectText(rc);
          else if (rc.localName === 'tab') runText += '    ';
          else if (rc.localName === 'br') runText += '\n';
        }
        if (runText.trim().length > 0) {
          nonEmptyRuns++;
          if (hasBold) boldRuns++;
          if (hasItalic) italicRuns++;
        }
        text += runText;
      }

      // Check embedded images (a:blip)
      const blips = findDescendants(child, 'blip');
      const imageRelIds = blips
        .map((b) => b.attrs['embed'] || b.attrs['r:embed'] || '')
        .filter(Boolean);

      elements.push({
        type: 'paragraph',
        text: text.trimEnd(),
        headingLevel,
        isBold: headingLevel > 0 || (nonEmptyRuns > 0 && boldRuns === nonEmptyRuns),
        isItalic: nonEmptyRuns > 0 && italicRuns === nonEmptyRuns,
        isListItem,
        imageRelIds,
      });
    } else if (child.localName === 'tbl') {
      const trNodes = findDescendants(child, 'tr');
      const rows: string[][] = [];
      for (const tr of trNodes) {
        const tcNodes = tr.children.filter((c: XmlNode) => c.localName === 'tc');
        const rowCells = tcNodes.map((tc) => {
          const cellTexts = findDescendants(tc, 't').map((t) => collectText(t));
          return cellTexts.join(' ').replace(/\s+/g, ' ').trim();
        });
        if (rowCells.length > 0) rows.push(rowCells);
      }
      if (rows.length > 0) {
        elements.push({ type: 'table', rows });
      }
    }
  }

  return elements;
}

/**
 * Converts a DOCX (or legacy DOC) ArrayBuffer into a paginated PDF Uint8Array.
 */
export async function convertWordBufferToPdf(
  buffer: ArrayBuffer | ArrayBufferLike,
  options: Partial<WordToPdfOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const pageSize = options.pageSize || 'a4';
  const marginKey = options.margin || 'normal';
  const baseFontSize = options.fontSize || 11;

  const [pageW, pageH] = PAGE_DIMENSIONS[pageSize];
  const margin = MARGINS[marginKey];
  const contentWidth = pageW - margin * 2;

  const bytes = new Uint8Array(buffer);
  let elements: DocElement[] = [];
  const imageMap: Record<string, Uint8Array> = {};

  if (isZipSignature(bytes)) {
    onProgress?.(25, 'Parsing DOCX structure and styles...');
    const zip = await JSZip.loadAsync(bytes);
    const docXmlFile = zip.file('word/document.xml');
    if (!docXmlFile) {
      throw new Error('Invalid DOCX archive: missing word/document.xml');
    }
    const docXml = await docXmlFile.async('string');
    elements = parseDocxXml(docXml);

    // Resolve embedded images if present
    const relsFile = zip.file('word/_rels/document.xml.rels');
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relsRoot = parseXml(relsXml);
      const relNodes = findDescendants(relsRoot, 'Relationship');
      for (const rel of relNodes) {
        const id = rel.attrs['Id'];
        const target = rel.attrs['Target'];
        if (id && target && /\.(png|jpe?g)$/i.test(target)) {
          const normPath = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
          const imgFile = zip.file(normPath) || zip.file(target);
          if (imgFile) {
            imageMap[id] = await imgFile.async('uint8array');
          }
        }
      }
    }
  } else {
    onProgress?.(25, 'Extracting text from legacy DOC document...');
    const paragraphs = extractLegacyDocText(bytes);
    elements = paragraphs.map((text) => ({
      type: 'paragraph',
      text,
      headingLevel: 0,
      isBold: false,
      isItalic: false,
      isListItem: false,
      imageRelIds: [],
    }));
  }

  onProgress?.(55, 'Laying out pages and typography...');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  let page: PDFPage = pdfDoc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 16) {
      page = pdfDoc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };

  for (const el of elements) {
    if (el.type === 'paragraph') {
      // Draw any embedded images in paragraph
      for (const relId of el.imageRelIds) {
        const imgBytes = imageMap[relId];
        if (!imgBytes) continue;
        try {
          const isPng = imgBytes[0] === 0x89 && imgBytes[1] === 0x50;
          const embedded = isPng ? await pdfDoc.embedPng(imgBytes) : await pdfDoc.embedJpg(imgBytes);
          const scale = Math.min(1, contentWidth / embedded.width, 320 / embedded.height);
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          ensureSpace(drawH + 10);
          page.drawImage(embedded, {
            x: margin,
            y: y - drawH,
            width: drawW,
            height: drawH,
          });
          y -= drawH + 12;
        } catch {
          // Skip unsupported image encoding
        }
      }

      if (!el.text.trim()) {
        y -= baseFontSize * 0.6;
        continue;
      }

      let size = baseFontSize;
      let spaceBefore = 0;
      let spaceAfter = 6;
      if (el.headingLevel === 1) {
        size = baseFontSize + 7;
        spaceBefore = 8;
        spaceAfter = 8;
      } else if (el.headingLevel === 2) {
        size = baseFontSize + 4;
        spaceBefore = 6;
        spaceAfter = 6;
      } else if (el.headingLevel === 3) {
        size = baseFontSize + 2;
        spaceBefore = 4;
        spaceAfter = 4;
      }

      y -= spaceBefore;
      const font: PDFFont = el.isBold ? fontBold : el.isItalic ? fontItalic : fontRegular;
      const prefix = el.isListItem ? '* ' : '';
      const indent = el.isListItem ? 14 : 0;
      const lines = wrapTextToLines(prefix + el.text, font, size, contentWidth - indent);
      const lineHeight = size * 1.4;

      for (const line of lines) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: margin + indent,
          y: y - size,
          size,
          font,
          color: el.headingLevel > 0 ? rgb(0.08, 0.12, 0.2) : rgb(0.15, 0.18, 0.24),
        });
        y -= lineHeight;
      }
      y -= spaceAfter;
    } else if (el.type === 'table') {
      const maxCols = Math.max(...el.rows.map((r) => r.length), 1);
      const colWidth = contentWidth / maxCols;
      const tableFontSize = Math.max(8.5, baseFontSize - 1.5);
      const lineH = tableFontSize * 1.35;

      y -= 4;
      for (let rIdx = 0; rIdx < el.rows.length; rIdx++) {
        const row = el.rows[rIdx];
        const isHeader = rIdx === 0;
        const cellFont = isHeader ? fontBold : fontRegular;
        const wrappedCells = row.map((cell) =>
          wrapTextToLines(sanitizeWinAnsi(cell), cellFont, tableFontSize, colWidth - 10)
        );
        const maxLines = Math.max(...wrappedCells.map((c) => c.length), 1);
        const rowHeight = maxLines * lineH + 10;

        ensureSpace(rowHeight + 4);

        for (let cIdx = 0; cIdx < maxCols; cIdx++) {
          const cellX = margin + cIdx * colWidth;
          page.drawRectangle({
            x: cellX,
            y: y - rowHeight,
            width: colWidth,
            height: rowHeight,
            color: isHeader ? rgb(0.94, 0.96, 0.98) : rgb(1, 1, 1),
            borderColor: rgb(0.82, 0.85, 0.9),
            borderWidth: 0.75,
          });

          const cellLines = wrappedCells[cIdx] || [''];
          cellLines.forEach((ln, lIdx) => {
            page.drawText(ln, {
              x: cellX + 5,
              y: y - 6 - tableFontSize - lIdx * lineH,
              size: tableFontSize,
              font: cellFont,
              color: rgb(0.12, 0.15, 0.2),
            });
          });
        }
        y -= rowHeight;
      }
      y -= 10;
    }
  }

  // Add subtle footer page numbers
  const allPages = pdfDoc.getPages();
  allPages.forEach((pg, idx) => {
    const label = `Page ${idx + 1} of ${allPages.length}`;
    const lw = fontRegular.widthOfTextAtSize(label, 8.5);
    pg.drawText(label, {
      x: (pageW - lw) / 2,
      y: 22,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.55, 0.6, 0.68),
    });
  });

  onProgress?.(95, 'Finalizing PDF document...');
  return await pdfDoc.save();
}

export async function executeWordToPdf(
  files: File[],
  options: WordToPdfOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a Word (.docx or .doc) file to convert');
  }

  const file = files[0];
  onProgress({ percentage: 15, message: 'Reading Word document...' });
  const buffer = await readFileAsArrayBuffer(file);

  const pdfBytes = await convertWordBufferToPdf(buffer, options, (pct, msg) => {
    onProgress({ percentage: pct, message: msg });
  });

  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Word document converted to PDF!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
