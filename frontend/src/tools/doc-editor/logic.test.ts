import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  applyPdfEdits,
  exportDocxBlocksToDocx,
  exportDocxBlocksToPdf,
  parseDocxToEditableBlocks,
} from './logic';

describe('Edit PDF & Word Tool', () => {
  it('applies text replacement, Find & Replace, highlights, and overlays to a PDF', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 400]);
    page.drawText('Draft Contract 2025', { x: 40, y: 340, size: 14, font });
    const pdfBytes = await doc.save();

    const editedBytes = await applyPdfEdits(pdfBytes.buffer as ArrayBuffer, {
      findText: '2025',
      replaceText: '2026',
      overlays: [
        {
          id: 't1',
          type: 'text',
          pageNumber: 1,
          xPct: 10,
          yPct: 40,
          text: 'Approved Signoff',
          fontSize: 12,
          color: '#0f172a',
          bold: true,
          whiteoutBg: false,
        },
        {
          id: 'h1',
          type: 'highlight',
          pageNumber: 1,
          xPct: 8,
          yPct: 12,
          widthPct: 50,
          heightPct: 5,
          color: '#facc15',
          opacity: 0.35,
        },
      ],
    });

    const parsed = await pdfjsLib.getDocument({ data: editedBytes.slice() }).promise;
    const p1 = await parsed.getPage(1);
    const content = await p1.getTextContent();
    const text = content.items.map((i: any) => i.str || '').join(' ');

    expect(text).toContain('Draft Contract 2026');
    expect(text).toContain('Approved Signoff');
  });

  it('parses a DOCX file into editable blocks and exports edited DOCX and PDF', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Project Brief</w:t></w:r></w:p>
          <w:p><w:r><w:t>Original paragraph text.</w:t></w:r></w:p>
        </w:body>
      </w:document>`
    );
    const docxBytes = await zip.generateAsync({ type: 'arraybuffer' });

    const blocks = await parseDocxToEditableBlocks(docxBytes);
    expect(blocks.length).toBe(2);
    expect(blocks[0].kind).toBe('heading1');

    if (blocks[1].kind !== 'table') {
      blocks[1].text = 'Updated paragraph content.';
    }

    const updatedDocx = await exportDocxBlocksToDocx(blocks, docxBytes);
    const outZip = await JSZip.loadAsync(updatedDocx);
    const xml = await outZip.file('word/document.xml')?.async('string');
    expect(xml).toContain('Updated paragraph content.');

    const pdfBytes = await exportDocxBlocksToPdf(blocks);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);
  });
});
