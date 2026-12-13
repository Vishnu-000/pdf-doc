import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { convertWordBufferToPdf } from './logic';

describe('Word to PDF Tool', () => {
  it('converts a DOCX buffer with headings, paragraphs, and tables into a valid PDF', async () => {
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p>
            <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
            <w:r><w:t>Quarterly Engineering Report</w:t></w:r>
          </w:p>
          <w:p>
            <w:r><w:t>All client-side pipelines passed verification.</w:t></w:r>
          </w:p>
          <w:tbl>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Module</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>Status</w:t></w:r></w:p></w:tc>
            </w:tr>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Converter</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>Ready</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
        </w:body>
      </w:document>`
    );

    const docxBytes = await zip.generateAsync({ type: 'arraybuffer' });
    const pdfBytes = await convertWordBufferToPdf(docxBytes, { pageSize: 'a4' });

    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);

    const parsed = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
    const page = await parsed.getPage(1);
    const content = await page.getTextContent();
    const text = content.items.map((i: any) => i.str || '').join(' ');

    expect(text).toContain('Quarterly Engineering Report');
    expect(text).toContain('All client-side pipelines passed verification');
    expect(text).toContain('Converter');
  });
});
