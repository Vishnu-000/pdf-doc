import { describe, it, expect } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { protectPdfBuffer } from '../protect/logic';
import { unlockPdfBuffer } from './logic';

describe('Unlock PDF Tool', () => {
  it('decrypts a password-protected PDF losslessly and strips encryption', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([400, 400]);
    page.drawText('Unlocked Secret Content 999', { x: 40, y: 340, size: 14, font });
    const plainBytes = await doc.save();

    const encryptedBytes = await protectPdfBuffer(plainBytes.buffer as ArrayBuffer, {
      password: 'MyDecryptionPassword',
    });

    // Wrong password must fail
    await expect(
      unlockPdfBuffer(encryptedBytes.buffer as ArrayBuffer, 'WrongPass')
    ).rejects.toThrow(/incorrect password/i);

    // Correct password unlocks the PDF
    const unlockedBytes = await unlockPdfBuffer(
      encryptedBytes.buffer as ArrayBuffer,
      'MyDecryptionPassword'
    );

    // Unlocked PDF must load cleanly without any password
    const loadedDoc = await PDFDocument.load(unlockedBytes);
    expect(loadedDoc.isEncrypted).toBe(false);
    expect(loadedDoc.getPageCount()).toBe(1);

    const opened = await pdfjsLib.getDocument({ data: unlockedBytes.slice() }).promise;
    const openedPage = await opened.getPage(1);
    const content = await openedPage.getTextContent();
    const text = content.items.map((i: any) => i.str || '').join(' ');
    expect(text).toContain('Unlocked Secret Content 999');
  });
});
