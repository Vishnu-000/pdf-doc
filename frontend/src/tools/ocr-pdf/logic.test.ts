import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { processOcrPdfBuffer } from './logic';

describe('OCR PDF Tool', () => {
  it('extracts text and builds searchable PDF or plain text output', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 400]);
    page.drawText('Scanned Invoice Total: $1,250.00', { x: 40, y: 340, size: 12, font });
    const pdfBytes = await doc.save();

    const textRes = await processOcrPdfBuffer(pdfBytes.buffer as ArrayBuffer, {
      outputFormat: 'text',
      language: 'eng',
    });
    expect(textRes.extension).toBe('txt');
    expect(textRes.extractedText).toContain('Scanned Invoice Total: $1,250.00');

    const pdfRes = await processOcrPdfBuffer(pdfBytes.buffer as ArrayBuffer, {
      outputFormat: 'searchable-pdf',
      language: 'eng',
    });
    expect(pdfRes.extension).toBe('pdf');
    const outDoc = await PDFDocument.load(pdfRes.bytes);
    expect(outDoc.getPageCount()).toBe(1);
  });
});
