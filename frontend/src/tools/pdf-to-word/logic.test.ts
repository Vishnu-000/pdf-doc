import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { convertPdfBufferToDocx } from './logic';

describe('PDF to Word Tool', () => {
  it('converts a PDF buffer into a valid DOCX archive preserving text & headings', async () => {
    const doc = await PDFDocument.create();
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('Annual Strategy Brief', { x: 50, y: 780, size: 22, font: bold });
    page.drawText('Revenue grew across all core regions during fiscal year 2026.', {
      x: 50,
      y: 740,
      size: 11,
      font: regular,
    });
    const pdfBytes = await doc.save();

    const docxBytes = await convertPdfBufferToDocx(pdfBytes.buffer as ArrayBuffer, {
      preservePageBreaks: true,
      includePageLabels: true,
    });

    const zip = await JSZip.loadAsync(docxBytes);
    const docXml = await zip.file('word/document.xml')?.async('string');
    expect(docXml).toBeDefined();
    expect(docXml).toContain('Annual Strategy Brief');
    expect(docXml).toContain('Revenue grew across all core regions');
    expect(docXml).toContain('Page 1');
    expect(zip.file('word/styles.xml')).toBeTruthy();
    expect(zip.file('[Content_Types].xml')).toBeTruthy();
  });
});
