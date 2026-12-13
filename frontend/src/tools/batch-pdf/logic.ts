import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import { createZipArchive, ZipEntry } from '../../lib/zip-utils';
import { compressPdfBuffer, CompressionLevel } from '../compress/logic';
import { rotatePdfPages } from '../rotate/logic';
import { addWatermarkToPdf } from '../watermark/logic';
import { addPageNumbersToPdf } from '../page-numbers/logic';
import { protectPdfBuffer } from '../protect/logic';

export type BatchAction = 'compress' | 'rotate' | 'watermark' | 'page-numbers' | 'protect';

export interface BatchOptions {
  action: BatchAction;
  compressionLevel: CompressionLevel;
  rotationAngle: 90 | 180 | 270;
  watermarkText: string;
  protectPassword: string;
}

/**
 * Processes a single PDF buffer according to the selected batch action.
 */
export async function processSingleBatchBuffer(
  buffer: ArrayBuffer,
  options: BatchOptions
): Promise<Uint8Array> {
  switch (options.action) {
    case 'compress':
      return await compressPdfBuffer(buffer, options.compressionLevel || 'recommended');
    case 'rotate':
      return await rotatePdfPages(buffer, options.rotationAngle || 90);
    case 'watermark':
      return await addWatermarkToPdf(buffer, {
        text: options.watermarkText || 'CONFIDENTIAL',
        fontSize: 48,
        opacity: 0.35,
        rotation: 45,
        color: 'gray',
        position: 'center',
      });
    case 'page-numbers':
      return await addPageNumbersToPdf(buffer, {
        format: 'page_n_of_total',
        position: 'bottom-center',
        fontSize: 10,
        margin: 24,
        startFrom: 1,
      });
    case 'protect':
      return await protectPdfBuffer(buffer, {
        password: options.protectPassword,
      });
    default:
      throw new Error(`Unsupported batch action: ${options.action}`);
  }
}

export async function executeBatchPdf(
  files: File[],
  options: BatchOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please upload at least one PDF file for batch processing');
  }

  if (options.action === 'protect' && (!options.protectPassword || options.protectPassword.length < 4)) {
    throw new Error('Please enter a protection password with at least 4 characters');
  }

  if (options.action === 'watermark' && !options.watermarkText?.trim()) {
    throw new Error('Please enter watermark text for batch watermarking');
  }

  const entries: ZipEntry[] = [];
  let totalOriginalSize = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    totalOriginalSize += file.size;

    onProgress({
      percentage: Math.round(((i + 0.2) / files.length) * 85),
      message: `Processing ${file.name} (${i + 1} of ${files.length})...`,
    });

    const buffer = await readFileAsArrayBuffer(file);
    const outBytes = await processSingleBatchBuffer(buffer, options);

    const baseName = file.name.replace(/\.[^/.]+$/, '');
    entries.push({
      filename: `${baseName}_${options.action}.pdf`,
      content: outBytes,
    });
  }

  onProgress({ percentage: 90, message: 'Packaging processed PDFs into ZIP archive...' });
  const zipBlob = await createZipArchive(entries);
  onProgress({ percentage: 100, message: `Batch processed ${files.length} document(s)!` });

  return {
    blob: zipBlob,
    filename: `pdf_doc_batch_${options.action}_${files.length}_files.zip`,
    mimeType: 'application/zip',
    stats: {
      originalSize: totalOriginalSize,
      outputSize: zipBlob.size,
      fileCount: files.length,
    },
  };
}
