import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { decryptPdfBuffer } from '../../lib/pdf-crypto';

export interface UnlockOptions {
  password: string;
}

/**
 * Unlocks a password-protected PDF buffer in-browser
 */
export async function unlockPdfBuffer(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  password: string = ''
): Promise<Uint8Array> {
  return await decryptPdfBuffer(pdfBuffer, password);
}

/**
 * Execution handler for ToolShell
 */
export async function executeUnlock(
  files: File[],
  options: UnlockOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PDF file to unlock');
  }

  const file = files[0];
  onProgress({ percentage: 20, message: 'Reading encrypted PDF locally...' });
  const buffer = await readFileAsArrayBuffer(file);

  onProgress({ percentage: 60, message: 'Decrypting and stripping security locks...' });
  const unlockedBytes = await unlockPdfBuffer(buffer, options.password || '');

  const blob = new Blob([unlockedBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Document unlocked!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}_unlocked.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
