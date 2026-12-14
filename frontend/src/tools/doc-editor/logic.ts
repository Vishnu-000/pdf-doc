import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { loadPdfDocument } from '../../lib/pdf-renderer';
import {
  parseXml,
  findChild,
  findDescendants,
  collectText,
  escapeXml,
  sanitizeWinAnsi,
  wrapTextToLines,
  XmlNode,
} from '../../lib/office-utils';

export type PdfOverlayTool = 'select' | 'text' | 'highlight' | 'redact' | 'draw';

export interface PdfTextBlock {
  id: string;
  pageNumber: number; // 1-based
  text: string;
  xPct: number; // 0..100 from left
  yPct: number; // 0..100 from top
  widthPct: number;
  heightPct: number;
  fontSize: number;
}

export interface PdfOverlayText {
  id: string;
  type: 'text';
  pageNumber: number;
  xPct: number;
  yPct: number;
  text: string;
  fontSize: number;
  color: string;
  bold?: boolean;
  whiteoutBg?: boolean;
  maskWidthPct?: number;
  maskHeightPct?: number;
}

export interface PdfOverlayBox {
  id: string;
  type: 'highlight' | 'redact';
  pageNumber: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  color: string;
  opacity?: number;
}

export interface PdfOverlayDraw {
  id: string;
  type: 'draw';
  pageNumber: number;
  points: { xPct: number; yPct: number }[];
  color: string;
  strokeWidth: number;
}

export interface PdfOverlayImage {
  id: string;
  type: 'image';
  pageNumber: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  dataUrl: string;
}

export type PdfOverlayElement =
  | PdfOverlayText
  | PdfOverlayBox
  | PdfOverlayDraw
  | PdfOverlayImage;

export type EditableDocxBlock =
  | {
      id: string;
      kind: 'heading1' | 'heading2' | 'heading3' | 'paragraph' | 'bullet';
      text: string;
      bold?: boolean;
      italic?: boolean;
    }
  | {
      id: string;
      kind: 'table';
      rows: string[][];
    };

export interface DocEditorOptions {
  // Shared Find & Replace
  findText: string;
  replaceText: string;
  // PDF Editor state
  overlays: PdfOverlayElement[];
  pageRotations: Record<number, number>; // 1-based pageNumber -> extra degrees
  deletedPages: number[]; // 1-based
  defaultTextColor: string;
  defaultFontSize: number;
  defaultHighlightColor: string;
  // Word Editor state
  docxBlocks: EditableDocxBlock[];
  docxExportFormat: 'docx' | 'pdf';
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgb(0.1, 0.1, 0.1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.1,
    Number.isFinite(g) ? g : 0.1,
    Number.isFinite(b) ? b : 0.1
  );
}

/**
 * Extracts editable text blocks (grouped by line) with percentage coordinates from a PDF page.
 */
export async function extractPdfPageTextBlocks(
  pdfBuffer: ArrayBuffer,
  pageNumber: number
): Promise<PdfTextBlock[]> {
  const doc = await loadPdfDocument(pdfBuffer);
  if (pageNumber < 1 || pageNumber > doc.numPages) return [];
  const page = await doc.getPage(pageNumber);
  const vp = page.getViewport({ scale: 1.0 });
  const content = await page.getTextContent();

  const buckets: {
    y: number;
    size: number;
    items: { x: number; w: number; str: string }[];
  }[] = [];

  for (const raw of content.items as any[]) {
    const str = (raw.str || '').toString();
    if (!str.trim()) continue;
    const x = raw.transform?.[4] ?? 0;
    const y = raw.transform?.[5] ?? 0;
    const size = Math.max(7, Math.abs(raw.transform?.[0] ?? raw.height ?? 11));
    const w = Math.max(8, raw.width ?? str.length * size * 0.52);

    let bucket = buckets.find((b) => Math.abs(b.y - y) <= Math.max(3, size * 0.45));
    if (!bucket) {
      bucket = { y, size, items: [] };
      buckets.push(bucket);
    }
    bucket.items.push({ x, w, str });
  }

  buckets.sort((a, b) => b.y - a.y);

  return buckets.map((b, idx) => {
    b.items.sort((a, c) => a.x - c.x);
    const minX = b.items[0].x;
    const last = b.items[b.items.length - 1];
    const maxX = last.x + last.w;
    const text = b.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
    const topY = vp.height - b.y - b.size * 0.9;

    return {
      id: `p${pageNumber}-line-${idx}`,
      pageNumber,
      text,
      xPct: Math.max(0, Math.min(96, (minX / vp.width) * 100)),
      yPct: Math.max(0, Math.min(96, (topY / vp.height) * 100)),
      widthPct: Math.max(6, Math.min(98, ((maxX - minX) / vp.width) * 100 + 1.5)),
      heightPct: Math.max(2.2, ((b.size * 1.35) / vp.height) * 100),
      fontSize: Math.round(b.size),
    };
  });
}

/**
 * Applies Find & Replace across all pages of a PDF by masking matched lines and redrawing text.
 */
async function buildFindReplaceOverlays(
  pdfBuffer: ArrayBuffer,
  findText: string,
  replaceText: string
): Promise<PdfOverlayText[]> {
  if (!findText.trim()) return [];
  const doc = await loadPdfDocument(pdfBuffer);
  const generated: PdfOverlayText[] = [];
  const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'g');

  for (let p = 1; p <= doc.numPages; p++) {
    const blocks = await extractPdfPageTextBlocks(pdfBuffer, p);
    for (const blk of blocks) {
      if (regex.test(blk.text)) {
        regex.lastIndex = 0;
        const updated = blk.text.replace(regex, replaceText);
        generated.push({
          id: `fr-${blk.id}`,
          type: 'text',
          pageNumber: p,
          xPct: blk.xPct,
          yPct: blk.yPct,
          text: updated,
          fontSize: blk.fontSize,
          color: '#0f172a',
          whiteoutBg: true,
          maskWidthPct: blk.widthPct + 2,
          maskHeightPct: blk.heightPct + 0.6,
        });
      }
    }
  }
  return generated;
}

/**
 * Applies visual annotations, text edits, redactions, drawings, images, rotations, and Find & Replace to a PDF buffer.
 */
export async function applyPdfEdits(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  options: Partial<DocEditorOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const buf = pdfBuffer as ArrayBuffer;
  onProgress?.(15, 'Loading PDF document...');
  const pdfDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const overlays: PdfOverlayElement[] = [...(options.overlays || [])];

  if (options.findText && options.findText.trim()) {
    onProgress?.(30, `Applying Find & Replace for "${options.findText}"...`);
    const frOverlays = await buildFindReplaceOverlays(
      buf,
      options.findText,
      options.replaceText ?? ''
    );
    overlays.unshift(...frOverlays);
  }

  onProgress?.(55, 'Rendering annotations, text edits, and graphics...');
  const totalPages = pdfDoc.getPageCount();

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    const pageNum = pageIdx + 1;
    const page = pdfDoc.getPage(pageIdx);
    const { width: pageW, height: pageH } = page.getSize();

    const extraRot = options.pageRotations?.[pageNum] || 0;
    if (extraRot !== 0) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + extraRot) % 360));
    }

    const pageOverlays = overlays.filter((o) => o.pageNumber === pageNum);

    for (const el of pageOverlays) {
      if (el.type === 'redact' || el.type === 'highlight') {
        const w = (el.widthPct / 100) * pageW;
        const h = (el.heightPct / 100) * pageH;
        const x = (el.xPct / 100) * pageW;
        const y = pageH - (el.yPct / 100) * pageH - h;

        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color: hexToRgb(el.color || (el.type === 'redact' ? '#000000' : '#facc15')),
          opacity: el.type === 'redact' ? 1 : el.opacity ?? 0.35,
        });
      } else if (el.type === 'text') {
        const font = el.bold ? fontBold : fontRegular;
        const size = Math.max(6, Math.min(72, el.fontSize || 12));
        const x = (el.xPct / 100) * pageW;
        const topY = pageH - (el.yPct / 100) * pageH;
        const safeText = sanitizeWinAnsi(el.text);
        const lines = safeText.split(/\r?\n/);

        if (el.whiteoutBg) {
          const textW = Math.max(
            ...lines.map((l) => font.widthOfTextAtSize(l || ' ', size)),
            24
          );
          const maskW = el.maskWidthPct ? (el.maskWidthPct / 100) * pageW : textW + 8;
          const maskH = el.maskHeightPct
            ? (el.maskHeightPct / 100) * pageH
            : lines.length * size * 1.3 + 4;
          page.drawRectangle({
            x: Math.max(0, x - 2),
            y: Math.max(0, topY - maskH + 2),
            width: maskW,
            height: maskH,
            color: rgb(1, 1, 1),
          });
        }

        lines.forEach((ln, lIdx) => {
          page.drawText(ln, {
            x,
            y: topY - size - lIdx * (size * 1.25),
            size,
            font,
            color: hexToRgb(el.color || '#0f172a'),
          });
        });
      } else if (el.type === 'draw' && el.points.length >= 2) {
        const strokeColor = hexToRgb(el.color || '#dc2626');
        const thickness = Math.max(1, el.strokeWidth || 2);
        for (let i = 1; i < el.points.length; i++) {
          const p0 = el.points[i - 1];
          const p1 = el.points[i];
          page.drawLine({
            start: {
              x: (p0.xPct / 100) * pageW,
              y: pageH - (p0.yPct / 100) * pageH,
            },
            end: {
              x: (p1.xPct / 100) * pageW,
              y: pageH - (p1.yPct / 100) * pageH,
            },
            thickness,
            color: strokeColor,
          });
        }
      } else if (el.type === 'image' && el.dataUrl) {
        try {
          const base64 = el.dataUrl.split(',')[1];
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
          const isPng = el.dataUrl.startsWith('data:image/png');
          const embedded = isPng ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
          const w = (el.widthPct / 100) * pageW;
          const h = (el.heightPct / 100) * pageH;
          const x = (el.xPct / 100) * pageW;
          const y = pageH - (el.yPct / 100) * pageH - h;
          page.drawImage(embedded, { x, y, width: w, height: h });
        } catch {
          // Ignore malformed image overlay
        }
      }
    }
  }

  // Delete marked pages in reverse index order (keep at least 1 page)
  const deleted = new Set(options.deletedPages || []);
  if (deleted.size > 0 && deleted.size < totalPages) {
    for (let idx = totalPages - 1; idx >= 0; idx--) {
      if (deleted.has(idx + 1)) {
        pdfDoc.removePage(idx);
      }
    }
  }

  onProgress?.(94, 'Saving edited PDF...');
  return await pdfDoc.save();
}

/**
 * Parses a DOCX archive into editable structured blocks (headings, paragraphs, bullets, tables).
 */
export async function parseDocxToEditableBlocks(
  buffer: ArrayBuffer | ArrayBufferLike
): Promise<EditableDocxBlock[]> {
  const zip = await JSZip.loadAsync(new Uint8Array(buffer));
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid DOCX document: missing word/document.xml');
  }

  const root = parseXml(await docFile.async('string'));
  const body = findChild(root, 'body') ?? findDescendants(root, 'body')[0] ?? root;
  const blocks: EditableDocxBlock[] = [];
  let seq = 0;

  for (const child of body.children) {
    if (child.localName === 'p') {
      const pPr = findChild(child, 'pPr');
      const pStyle = pPr ? findChild(pPr, 'pStyle') : undefined;
      const styleVal = (pStyle?.attrs['val'] || pStyle?.attrs['w:val'] || '').toLowerCase();
      const isBullet = Boolean(pPr && findChild(pPr, 'numPr'));

      let kind: 'heading1' | 'heading2' | 'heading3' | 'paragraph' | 'bullet' = 'paragraph';
      if (styleVal.includes('title') || styleVal === 'heading1' || styleVal === '1') kind = 'heading1';
      else if (styleVal === 'heading2' || styleVal === '2') kind = 'heading2';
      else if (styleVal === 'heading3' || styleVal === '3') kind = 'heading3';
      else if (isBullet) kind = 'bullet';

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
        if (runText.trim()) {
          nonEmptyRuns++;
          if (hasBold) boldRuns++;
          if (hasItalic) italicRuns++;
        }
        text += runText;
      }

      if (text.trim()) {
        blocks.push({
          id: `blk-${seq++}`,
          kind,
          text: text.trimEnd(),
          bold: kind.startsWith('heading') || (nonEmptyRuns > 0 && boldRuns === nonEmptyRuns),
          italic: nonEmptyRuns > 0 && italicRuns === nonEmptyRuns,
        });
      }
    } else if (child.localName === 'tbl') {
      const trNodes = findDescendants(child, 'tr');
      const rows: string[][] = [];
      for (const tr of trNodes) {
        const tcNodes = tr.children.filter((c: XmlNode) => c.localName === 'tc');
        const cells = tcNodes.map((tc) =>
          findDescendants(tc, 't')
            .map((t) => collectText(t))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim()
        );
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length > 0) {
        blocks.push({ id: `blk-${seq++}`, kind: 'table', rows });
      }
    }
  }

  return blocks.length > 0
    ? blocks
    : [{ id: 'blk-0', kind: 'paragraph', text: '' }];
}

function applyFindReplaceToBlocks(
  blocks: EditableDocxBlock[],
  findText?: string,
  replaceText?: string
): EditableDocxBlock[] {
  if (!findText || !findText.trim()) return blocks;
  const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'g');
  const rep = replaceText ?? '';

  return blocks.map((b) => {
    if (b.kind === 'table') {
      return {
        ...b,
        rows: b.rows.map((r) => r.map((cell) => cell.replace(regex, rep))),
      };
    }
    return { ...b, text: b.text.replace(regex, rep) };
  });
}

/**
 * Exports edited DOCX blocks back into a valid Word (.docx) archive.
 */
export async function exportDocxBlocksToDocx(
  blocks: EditableDocxBlock[],
  originalBuffer?: ArrayBuffer | ArrayBufferLike
): Promise<Uint8Array> {
  const zip = originalBuffer
    ? await JSZip.loadAsync(new Uint8Array(originalBuffer))
    : new JSZip();

  const bodyXmlParts: string[] = [];

  for (const blk of blocks) {
    if (blk.kind === 'table') {
      const rowsXml = blk.rows
        .map((row) => {
          const cellsXml = row
            .map(
              (cell) =>
                `<w:tc><w:p><w:r><w:t xml:space="preserve">${escapeXml(cell)}</w:t></w:r></w:p></w:tc>`
            )
            .join('');
          return `<w:tr>${cellsXml}</w:tr>`;
        })
        .join('');
      bodyXmlParts.push(`<w:tbl>${rowsXml}</w:tbl>`);
      continue;
    }

    const styleMap: Record<string, string> = {
      heading1: 'Heading1',
      heading2: 'Heading2',
      heading3: 'Heading3',
    };
    const pStyleXml = styleMap[blk.kind]
      ? `<w:pStyle w:val="${styleMap[blk.kind]}"/>`
      : '';
    const rPrParts: string[] = [];
    if (blk.bold || blk.kind.startsWith('heading')) rPrParts.push('<w:b/>');
    if (blk.italic) rPrParts.push('<w:i/>');
    const rPrXml = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';

    const prefix = blk.kind === 'bullet' ? '• ' : '';
    bodyXmlParts.push(
      `<w:p>${pStyleXml ? `<w:pPr>${pStyleXml}</w:pPr>` : ''}<w:r>${rPrXml}<w:t xml:space="preserve">${escapeXml(
        prefix + blk.text
      )}</w:t></w:r></w:p>`
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXmlParts.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('word/document.xml', documentXml);

  if (!zip.file('[Content_Types].xml')) {
    zip.file(
      '[Content_Types].xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
    );
  }
  if (!zip.file('_rels/.rels')) {
    zip.file(
      '_rels/.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
    );
  }

  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * Exports edited DOCX blocks into a clean paginated PDF.
 */
export async function exportDocxBlocksToPdf(blocks: EditableDocxBlock[]): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 52;
  const contentW = pageW - margin * 2;
  let page = pdfDoc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageW, pageH]);
      y = pageH - margin;
    }
  };

  for (const blk of blocks) {
    if (blk.kind === 'table') {
      const cols = Math.max(...blk.rows.map((r) => r.length), 1);
      const colW = contentW / cols;
      for (let rIdx = 0; rIdx < blk.rows.length; rIdx++) {
        const row = blk.rows[rIdx];
        const fnt = rIdx === 0 ? fontBold : fontRegular;
        const wrapped = row.map((c) => wrapTextToLines(c, fnt, 9.5, colW - 8));
        const maxLines = Math.max(...wrapped.map((w) => w.length), 1);
        const rowH = maxLines * 13 + 8;
        ensureSpace(rowH + 4);
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          const cx = margin + cIdx * colW;
          page.drawRectangle({
            x: cx,
            y: y - rowH,
            width: colW,
            height: rowH,
            color: rIdx === 0 ? rgb(0.94, 0.96, 0.98) : rgb(1, 1, 1),
            borderColor: rgb(0.82, 0.85, 0.9),
            borderWidth: 0.75,
          });
          (wrapped[cIdx] || ['']).forEach((ln, li) => {
            page.drawText(ln, {
              x: cx + 4,
              y: y - 14 - li * 13,
              size: 9.5,
              font: fnt,
              color: rgb(0.12, 0.15, 0.2),
            });
          });
        }
        y -= rowH;
      }
      y -= 10;
      continue;
    }

    const size =
      blk.kind === 'heading1'
        ? 18
        : blk.kind === 'heading2'
        ? 15
        : blk.kind === 'heading3'
        ? 13
        : 11;
    const fnt =
      blk.bold || blk.kind.startsWith('heading')
        ? fontBold
        : blk.italic
        ? fontItalic
        : fontRegular;
    const prefix = blk.kind === 'bullet' ? '* ' : '';
    const indent = blk.kind === 'bullet' ? 14 : 0;
    const lines = wrapTextToLines(prefix + blk.text, fnt, size, contentW - indent);
    const lineH = size * 1.4;

    if (blk.kind.startsWith('heading')) y -= 6;
    for (const ln of lines) {
      ensureSpace(lineH);
      page.drawText(sanitizeWinAnsi(ln), {
        x: margin + indent,
        y: y - size,
        size,
        font: fnt,
        color: blk.kind.startsWith('heading') ? rgb(0.08, 0.12, 0.2) : rgb(0.18, 0.22, 0.28),
      });
      y -= lineH;
    }
    y -= 6;
  }

  return await pdfDoc.save();
}

export async function executeDocEditor(
  files: File[],
  options: DocEditorOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please upload a PDF or Word (.docx) document to edit');
  }

  const file = files[0];
  const isDocx =
    file.name.toLowerCase().endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const buffer = await readFileAsArrayBuffer(file);
  const baseName = file.name.replace(/\.[^/.]+$/, '');

  if (isDocx) {
    onProgress({ percentage: 25, message: 'Loading Word document edits...' });
    let blocks =
      options.docxBlocks && options.docxBlocks.length > 0
        ? options.docxBlocks
        : await parseDocxToEditableBlocks(buffer);

    blocks = applyFindReplaceToBlocks(blocks, options.findText, options.replaceText);

    const exportFormat = options.docxExportFormat || 'docx';
    if (exportFormat === 'pdf') {
      onProgress({ percentage: 70, message: 'Rendering edited Word document to PDF...' });
      const pdfBytes = await exportDocxBlocksToPdf(blocks);
      const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
      onProgress({ percentage: 100, message: 'Edited PDF ready!' });
      return {
        blob,
        filename: `${baseName}_edited.pdf`,
        mimeType: 'application/pdf',
        stats: { originalSize: file.size, outputSize: blob.size },
      };
    }

    onProgress({ percentage: 70, message: 'Rebuilding edited DOCX package...' });
    const docxBytes = await exportDocxBlocksToDocx(blocks, buffer);
    const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const blob = new Blob([docxBytes as BlobPart], { type: mime });
    onProgress({ percentage: 100, message: 'Edited Word document ready!' });
    return {
      blob,
      filename: `${baseName}_edited.docx`,
      mimeType: mime,
      stats: { originalSize: file.size, outputSize: blob.size },
    };
  }

  // PDF editing path
  const pdfBytes = await applyPdfEdits(buffer, options, (pct, msg) =>
    onProgress({ percentage: pct, message: msg })
  );
  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Edited PDF ready!' });

  return {
    blob,
    filename: `${baseName}_edited.pdf`,
    mimeType: 'application/pdf',
    stats: { originalSize: file.size, outputSize: blob.size },
  };
}
