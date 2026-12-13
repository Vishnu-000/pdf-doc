import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { protectPdfBuffer } from './logic';

describe('Protect PDF Tool', () => {
  it('encrypts a PDF with a password and verifies protection via pdfjs-dist', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 400]);
    page.drawText('Confidential Payload 12345', { x: 40, y: 340, size: 14, font });
    const plainBytes = await doc.save();

    const encryptedBytes = await protectPdfBuffer(plainBytes.buffer as ArrayBuffer, {
      password: 'SecretPassword123',
      confirmPassword: 'SecretPassword123',
      allowPrinting: true,
      allowCopying: false,
    });

    expect(encryptedBytes.byteLength).toBeGreaterThan(0);

    // 1. Opening without a password must fail with PasswordException
    let noPwdFailed = false;
    try {
      await pdfjsLib.getDocument({ data: encryptedBytes.slice() }).promise;
    } catch (err: any) {
      noPwdFailed = err?.name === 'PasswordException';
    }
    expect(noPwdFailed).toBe(true);

    // 2. Opening with wrong password must fail
    let wrongPwdFailed = false;
    try {
      await pdfjsLib.getDocument({ data: encryptedBytes.slice(), password: 'WrongPassword' }).promise;
    } catch (err: any) {
      wrongPwdFailed = err?.name === 'PasswordException';
    }
    expect(wrongPwdFailed).toBe(true);

    // 3. Opening with correct password must succeed and preserve content
    const opened = await pdfjsLib.getDocument({
      data: encryptedBytes.slice(),
      password: 'SecretPassword123',
    }).promise;
    expect(opened.numPages).toBe(1);
    const openedPage = await opened.getPage(1);
    const textContent = await openedPage.getTextContent();
    const extractedText = textContent.items.map((item: any) => item.str || '').join(' ');
    expect(extractedText).toContain('Confidential Payload 12345');
  });

  it('rejects short or mismatched passwords', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const plainBytes = await doc.save();

    await expect(
      protectPdfBuffer(plainBytes.buffer as ArrayBuffer, { password: '123' })
    ).rejects.toThrow(/at least 4/i);

    await expect(
      protectPdfBuffer(plainBytes.buffer as ArrayBuffer, {
        password: 'ValidPassword',
        confirmPassword: 'DifferentPassword',
      })
    ).rejects.toThrow(/do not match/i);
  });
});
