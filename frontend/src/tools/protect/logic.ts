import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { encryptPdfBuffer } from '../../lib/pdf-crypto';

export interface ProtectOptions {
  password: string;
  confirmPassword?: string;
  allowPrinting?: boolean;
  allowCopying?: boolean;
  allowModifying?: boolean;
}

/**
 * Encrypts a PDF document in-browser using Standard Security Handler (128-bit RC4).
 */
export async function protectPdfBuffer(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  options: ProtectOptions
): Promise<Uint8Array> {
  if (!options.password || options.password.length < 4) {
    throw new Error('Please enter a password with at least 4 characters');
  }

  if (options.confirmPassword !== undefined && options.confirmPassword !== '' && options.password !== options.confirmPassword) {
    throw new Error('Passwords do not match');
  }

  return await encryptPdfBuffer(pdfBuffer, {
    password: options.password,
    allowPrinting: options.allowPrinting ?? true,
    allowCopying: options.allowCopying ?? true,
    allowModifying: options.allowModifying ?? false,
  });
}

/**
 * Execution handler for ToolShell
 */
export async function executeProtect(
  files: File[],
  options: ProtectOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PDF file to protect');
  }

  if (!options.password || options.password.length < 4) {
    throw new Error('Please enter a password with at least 4 characters');
  }

  if (options.confirmPassword && options.password !== options.confirmPassword) {
    throw new Error('Passwords do not match');
  }

  const file = files[0];
  onProgress({ percentage: 20, message: 'Reading PDF document locally...' });
  const buffer = await readFileAsArrayBuffer(file);

  onProgress({ percentage: 60, message: 'Applying 128-bit PDF encryption...' });
  const encryptedBytes = await protectPdfBuffer(buffer, options);

  const blob = new Blob([encryptedBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Document encrypted locally!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}_protected.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
