import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { comparePageTexts, comparePdfBuffers } from './logic';

describe('Compare PDF Tool', () => {
  it('detects added and removed text lines accurately', () => {
    const diff = comparePageTexts(
      'Section 1. Budget is $10,000. Approved by Finance.',
      'Section 1. Budget is $12,500. Approved by Finance. Deadline moved to Friday.'
    );

    expect(diff.removedLines).toContain('Budget is $10,000.');
    expect(diff.addedLines).toContain('Budget is $12,500.');
    expect(diff.addedLines).toContain('Deadline moved to Friday.');
    expect(diff.similarityPercent).toBeLessThan(100);
  });

  it('compares two PDF buffers and generates a valid diff report PDF', async () => {
    const makePdf = async (line: string) => {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage([400, 400]);
      page.drawText(line, { x: 40, y: 340, size: 12, font });
      return await doc.save();
    };

    const bufA = await makePdf('Contract Version One. Payment Net 30.');
    const bufB = await makePdf('Contract Version Two. Payment Net 45.');

    const { reportBytes, summary } = await comparePdfBuffers(
      bufA.buffer as ArrayBuffer,
      bufB.buffer as ArrayBuffer,
      'v1.pdf',
      'v2.pdf',
      { mode: 'text', sensitivity: 'normal' }
    );

    expect(summary.pagesCompared).toBe(1);
    expect(summary.changedPagesCount).toBe(1);
    const reportDoc = await PDFDocument.load(reportBytes);
    expect(reportDoc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
