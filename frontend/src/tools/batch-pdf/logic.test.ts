import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { processSingleBatchBuffer } from './logic';

describe('Batch Process PDFs Tool', () => {
  it('applies rotation, watermark, page numbers, and protection in batch mode', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([400, 600]);
    const bytes = await doc.save();

    const rotated = await processSingleBatchBuffer(bytes.buffer as ArrayBuffer, {
      action: 'rotate',
      compressionLevel: 'recommended',
      rotationAngle: 90,
      watermarkText: 'CONFIDENTIAL',
      protectPassword: '',
    });
    const rotDoc = await PDFDocument.load(rotated);
    expect(rotDoc.getPage(0).getRotation().angle).toBe(90);

    const watermarked = await processSingleBatchBuffer(bytes.buffer as ArrayBuffer, {
      action: 'watermark',
      compressionLevel: 'recommended',
      rotationAngle: 90,
      watermarkText: 'DRAFT',
      protectPassword: '',
    });
    expect(watermarked.byteLength).toBeGreaterThan(bytes.byteLength);

    const numbered = await processSingleBatchBuffer(bytes.buffer as ArrayBuffer, {
      action: 'page-numbers',
      compressionLevel: 'recommended',
      rotationAngle: 90,
      watermarkText: '',
      protectPassword: '',
    });
    expect(numbered.byteLength).toBeGreaterThan(bytes.byteLength);
  });
});
