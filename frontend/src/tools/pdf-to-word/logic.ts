import JSZip from 'jszip';
import { loadPdfDocument } from '../../lib/pdf-renderer';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { escapeXml } from '../../lib/office-utils';

export interface PdfToWordOptions {
  preservePageBreaks: boolean;
  includePageLabels: boolean;
}

interface TextLine {
  y: number;
  fontSize: number;
  text: string;
}

interface ExtractedPageBlock {
  pageNumber: number;
  lines: TextLine[];
}

function buildDocxStylesXml(): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="1E293B"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="180" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="334155"/></w:rPr>
  </w:style>
</w:styles>`;
}

/**
 * Extracts structured text lines from a PDF buffer and generates a standards-compliant DOCX blob/Uint8Array.
 */
export async function convertPdfBufferToDocx(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  options: Partial<PdfToWordOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const preservePageBreaks = options.preservePageBreaks ?? true;
  const includePageLabels = options.includePageLabels ?? false;

  onProgress?.(15, 'Loading PDF document...');
  const doc = await loadPdfDocument(pdfBuffer as ArrayBuffer);

  const totalPages = doc.numPages;
  const pages: ExtractedPageBlock[] = [];
  const allFontSizes: number[] = [];

  for (let i = 1; i <= totalPages; i++) {
    onProgress?.(15 + Math.round((i / totalPages) * 55), `Extracting layout from page ${i} of ${totalPages}...`);
    const page = await doc.getPage(i);
    const content = await page.getTextContent();

    // Group text items into horizontal lines by Y coordinate
    const lineBuckets: { y: number; items: { x: number; str: string; size: number }[] }[] = [];

    for (const rawItem of content.items as any[]) {
      const str = (rawItem.str || '').toString();
      if (!str.trim()) continue;
      const x = rawItem.transform?.[4] ?? 0;
      const y = rawItem.transform?.[5] ?? 0;
      const size = Math.abs(rawItem.transform?.[0] ?? rawItem.height ?? 11) || 11;
      allFontSizes.push(size);

      let bucket = lineBuckets.find((b) => Math.abs(b.y - y) < Math.max(3, size * 0.45));
      if (!bucket) {
        bucket = { y, items: [] };
        lineBuckets.push(bucket);
      }
      bucket.items.push({ x, str, size });
    }

    // Sort top-to-bottom (higher Y is higher on PDF page)
    lineBuckets.sort((a, b) => b.y - a.y);

    const lines: TextLine[] = lineBuckets.map((b) => {
      b.items.sort((a, c) => a.x - c.x);
      const text = b.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
      const avgSize = b.items.reduce((acc, it) => acc + it.size, 0) / b.items.length;
      return { y: b.y, fontSize: avgSize, text };
    });

    pages.push({ pageNumber: i, lines });
  }

  // Determine median body font size for heading detection
  const sortedSizes = [...allFontSizes].sort((a, b) => a - b);
  const medianSize = sortedSizes.length > 0 ? sortedSizes[Math.floor(sortedSizes.length / 2)] : 11;

  onProgress?.(80, 'Assembling Word DOCX package...');
  const paragraphsXml: string[] = [];

  pages.forEach((pg, pgIdx) => {
    if (pgIdx > 0 && preservePageBreaks) {
      paragraphsXml.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }

    if (includePageLabels) {
      paragraphsXml.push(
        `<w:p><w:r><w:rPr><w:color w:val="64748B"/><w:sz w:val="18"/></w:rPr><w:t>--- Page ${pg.pageNumber} ---</w:t></w:r></w:p>`
      );
    }

    if (pg.lines.length === 0) {
      paragraphsXml.push(
        '<w:p><w:r><w:rPr><w:i/><w:color w:val="94A3B8"/></w:rPr><w:t>(No selectable text on this page — use OCR PDF for scanned images)</w:t></w:r></w:p>'
      );
      return;
    }

    // Group adjacent body lines into paragraphs while keeping headings distinct
    let currentBodyBuffer = '';
    let prevY = pg.lines[0]?.y ?? 0;

    const flushBody = () => {
      if (currentBodyBuffer.trim()) {
        paragraphsXml.push(
          `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(
            currentBodyBuffer.trim()
          )}</w:t></w:r></w:p>`
        );
        currentBodyBuffer = '';
      }
    };

    for (const line of pg.lines) {
      const isHeading1 = line.fontSize >= medianSize * 1.4 && line.text.length < 140;
      const isHeading2 = !isHeading1 && line.fontSize >= medianSize * 1.2 && line.text.length < 140;
      const largeVerticalGap = Math.abs(prevY - line.y) > line.fontSize * 1.9;

      if (isHeading1 || isHeading2) {
        flushBody();
        const styleId = isHeading1 ? 'Heading1' : 'Heading2';
        paragraphsXml.push(
          `<w:p><w:pPr><w:pStyle w:val="${styleId}"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(
            line.text
          )}</w:t></w:r></w:p>`
        );
      } else {
        if (largeVerticalGap) flushBody();
        currentBodyBuffer = currentBodyBuffer ? `${currentBodyBuffer} ${line.text}` : line.text;
      }
      prevY = line.y;
    }
    flushBody();
  });

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );
  zip.file('word/styles.xml', buildDocxStylesXml());
  zip.file('word/document.xml', documentXml);

  onProgress?.(95, 'Compressing DOCX archive...');
  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function executePdfToWord(
  files: File[],
  options: PdfToWordOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PDF file to convert');
  }

  const file = files[0];
  onProgress({ percentage: 10, message: 'Reading PDF...' });
  const buffer = await readFileAsArrayBuffer(file);

  const docxBytes = await convertPdfBufferToDocx(buffer, options, (pct, msg) => {
    onProgress({ percentage: pct, message: msg });
  });

  const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const blob = new Blob([docxBytes as BlobPart], { type: mime });
  onProgress({ percentage: 100, message: 'PDF converted to Word (.docx)!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}.docx`,
    mimeType: mime,
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
