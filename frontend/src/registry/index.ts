import { ToolMetadata, ToolCategory } from './types';
import React from 'react';

// Core & Organize tools
import { mergeMetadata } from '../tools/merge/metadata';
import { executeMerge } from '../tools/merge/logic';
import { MergeComponent } from '../tools/merge/Component';

import { splitMetadata } from '../tools/split/metadata';
import { executeSplit } from '../tools/split/logic';
import { SplitComponent } from '../tools/split/Component';

import { removePagesMetadata } from '../tools/remove-pages/metadata';
import { executeRemovePages } from '../tools/remove-pages/logic';
import { RemovePagesComponent } from '../tools/remove-pages/Component';

import { extractPagesMetadata } from '../tools/extract-pages/metadata';
import { executeExtractPages } from '../tools/extract-pages/logic';
import { ExtractPagesComponent } from '../tools/extract-pages/Component';

import { organizeMetadata } from '../tools/organize/metadata';
import { executeOrganize } from '../tools/organize/logic';
import { OrganizeComponent } from '../tools/organize/Component';

import { batchPdfMetadata } from '../tools/batch-pdf/metadata';
import { executeBatchPdf } from '../tools/batch-pdf/logic';
import { BatchPdfComponent } from '../tools/batch-pdf/Component';

// Edit tools
import { rotateMetadata } from '../tools/rotate/metadata';
import { executeRotate } from '../tools/rotate/logic';
import { RotateComponent } from '../tools/rotate/Component';

import { pageNumbersMetadata } from '../tools/page-numbers/metadata';
import { executePageNumbers } from '../tools/page-numbers/logic';
import { PageNumbersComponent } from '../tools/page-numbers/Component';

import { watermarkMetadata } from '../tools/watermark/metadata';
import { executeWatermark } from '../tools/watermark/logic';
import { WatermarkComponent } from '../tools/watermark/Component';

import { signMetadata } from '../tools/sign/metadata';
import { executeSign } from '../tools/sign/logic';
import { SignComponent } from '../tools/sign/Component';

import { docEditorMetadata } from '../tools/doc-editor/metadata';
import { executeDocEditor } from '../tools/doc-editor/logic';
import { DocEditorComponent } from '../tools/doc-editor/Component';

// Conversion tools
import { jpgToPdfMetadata } from '../tools/jpg-to-pdf/metadata';
import { executeJpgToPdf } from '../tools/jpg-to-pdf/logic';
import { JpgToPdfComponent } from '../tools/jpg-to-pdf/Component';

import { wordToPdfMetadata } from '../tools/word-to-pdf/metadata';
import { executeWordToPdf } from '../tools/word-to-pdf/logic';
import { WordToPdfComponent } from '../tools/word-to-pdf/Component';

import { excelToPdfMetadata } from '../tools/excel-to-pdf/metadata';
import { executeExcelToPdf } from '../tools/excel-to-pdf/logic';
import { ExcelToPdfComponent } from '../tools/excel-to-pdf/Component';

import { pptToPdfMetadata } from '../tools/ppt-to-pdf/metadata';
import { executePptToPdf } from '../tools/ppt-to-pdf/logic';
import { PptToPdfComponent } from '../tools/ppt-to-pdf/Component';

import { pdfToJpgMetadata } from '../tools/pdf-to-jpg/metadata';
import { executePdfToJpg } from '../tools/pdf-to-jpg/logic';
import { PdfToJpgComponent } from '../tools/pdf-to-jpg/Component';

import { pdfToWordMetadata } from '../tools/pdf-to-word/metadata';
import { executePdfToWord } from '../tools/pdf-to-word/logic';
import { PdfToWordComponent } from '../tools/pdf-to-word/Component';

// Optimize & Security tools
import { compressMetadata } from '../tools/compress/metadata';
import { executeCompress } from '../tools/compress/logic';
import { CompressComponent } from '../tools/compress/Component';

import { repairMetadata } from '../tools/repair/metadata';
import { executeRepair } from '../tools/repair/logic';
import { RepairComponent } from '../tools/repair/Component';

import { protectMetadata } from '../tools/protect/metadata';
import { executeProtect } from '../tools/protect/logic';
import { ProtectComponent } from '../tools/protect/Component';

import { unlockMetadata } from '../tools/unlock/metadata';
import { executeUnlock } from '../tools/unlock/logic';
import { UnlockComponent } from '../tools/unlock/Component';

// PDF Intelligence tools
import { ocrPdfMetadata } from '../tools/ocr-pdf/metadata';
import { executeOcrPdf } from '../tools/ocr-pdf/logic';
import { OcrPdfComponent } from '../tools/ocr-pdf/Component';

import { comparePdfMetadata } from '../tools/compare-pdf/metadata';
import { executeComparePdf } from '../tools/compare-pdf/logic';
import { ComparePdfComponent } from '../tools/compare-pdf/Component';

import { aiSummaryMetadata } from '../tools/ai-summary/metadata';
import { executeAiSummary } from '../tools/ai-summary/logic';
import { AiSummaryComponent } from '../tools/ai-summary/Component';

export interface ActiveToolDefinition {
  metadata: ToolMetadata;
  execute: (...args: any[]) => Promise<any>;
  Component?: React.ComponentType<any>;
  defaultOptions?: any;
}

// All active in-browser tools
export const ACTIVE_TOOLS: Record<string, ActiveToolDefinition> = {
  'merge-pdf': {
    metadata: mergeMetadata,
    execute: executeMerge,
    Component: MergeComponent,
    defaultOptions: { outputFileName: '' },
  },
  'split-pdf': {
    metadata: splitMetadata,
    execute: executeSplit,
    Component: SplitComponent,
    defaultOptions: { mode: 'range', rangeString: '' },
  },
  'remove-pages': {
    metadata: removePagesMetadata,
    execute: executeRemovePages,
    Component: RemovePagesComponent,
    defaultOptions: { pagesToRemove: [], rangeString: '' },
  },
  'extract-pages': {
    metadata: extractPagesMetadata,
    execute: executeExtractPages,
    Component: ExtractPagesComponent,
    defaultOptions: { extractMode: 'single-pdf', rangeString: '' },
  },
  'organize-pdf': {
    metadata: organizeMetadata,
    execute: executeOrganize,
    Component: OrganizeComponent,
    defaultOptions: { pages: [] },
  },
  'batch-pdf': {
    metadata: batchPdfMetadata,
    execute: executeBatchPdf,
    Component: BatchPdfComponent,
    defaultOptions: {
      action: 'rotate',
      compressionLevel: 'recommended',
      rotationAngle: 90,
      watermarkText: 'CONFIDENTIAL',
      protectPassword: '',
    },
  },
  'rotate-pdf': {
    metadata: rotateMetadata,
    execute: executeRotate,
    Component: RotateComponent,
    defaultOptions: { angle: 90, scope: 'all' },
  },
  'page-numbers': {
    metadata: pageNumbersMetadata,
    execute: executePageNumbers,
    Component: PageNumbersComponent,
    defaultOptions: {
      format: 'page_n_of_total',
      position: 'bottom-center',
      fontSize: 10,
      margin: 24,
      startFrom: 1,
    },
  },
  'watermark': {
    metadata: watermarkMetadata,
    execute: executeWatermark,
    Component: WatermarkComponent,
    defaultOptions: {
      text: 'CONFIDENTIAL',
      fontSize: 48,
      opacity: 0.35,
      rotation: 45,
      color: 'gray',
      position: 'center',
    },
  },
  'sign-pdf': {
    metadata: signMetadata,
    execute: executeSign,
    Component: SignComponent,
    defaultOptions: {
      position: 'bottom-right',
      pageNumber: 1,
      signatureWidth: 160,
      signatureHeight: 60,
    },
  },
  'doc-editor': {
    metadata: docEditorMetadata,
    execute: executeDocEditor,
    Component: DocEditorComponent,
    defaultOptions: {
      findText: '',
      replaceText: '',
      overlays: [],
      pageRotations: {},
      deletedPages: [],
      defaultTextColor: '#0f172a',
      defaultFontSize: 14,
      defaultHighlightColor: '#facc15',
      docxBlocks: [],
      docxExportFormat: 'docx',
    },
  },
  'jpg-to-pdf': {
    metadata: jpgToPdfMetadata,
    execute: executeJpgToPdf,
    Component: JpgToPdfComponent,
    defaultOptions: {
      pageOrientation: 'auto',
      pageSize: 'a4',
      margin: 'small',
    },
  },
  'word-to-pdf': {
    metadata: wordToPdfMetadata,
    execute: executeWordToPdf,
    Component: WordToPdfComponent,
    defaultOptions: {
      pageSize: 'a4',
      margin: 'normal',
      fontSize: 11,
    },
  },
  'excel-to-pdf': {
    metadata: excelToPdfMetadata,
    execute: executeExcelToPdf,
    Component: ExcelToPdfComponent,
    defaultOptions: {
      orientation: 'landscape',
      pageSize: 'a4',
      showGridlines: true,
    },
  },
  'ppt-to-pdf': {
    metadata: pptToPdfMetadata,
    execute: executePptToPdf,
    Component: PptToPdfComponent,
    defaultOptions: {
      aspectRatio: '16:9',
      includeSlideNumbers: true,
    },
  },
  'pdf-to-jpg': {
    metadata: pdfToJpgMetadata,
    execute: executePdfToJpg,
    Component: PdfToJpgComponent,
    defaultOptions: {
      imageFormat: 'jpeg',
      quality: 'normal',
    },
  },
  'pdf-to-word': {
    metadata: pdfToWordMetadata,
    execute: executePdfToWord,
    Component: PdfToWordComponent,
    defaultOptions: {
      preservePageBreaks: true,
      includePageLabels: false,
    },
  },
  'compress-pdf': {
    metadata: compressMetadata,
    execute: executeCompress,
    Component: CompressComponent,
    defaultOptions: { level: 'recommended' },
  },
  'repair-pdf': {
    metadata: repairMetadata,
    execute: executeRepair,
    Component: RepairComponent,
    defaultOptions: { mode: 'standard' },
  },
  'protect-pdf': {
    metadata: protectMetadata,
    execute: executeProtect,
    Component: ProtectComponent,
    defaultOptions: {
      password: '',
      confirmPassword: '',
      allowPrinting: true,
      allowCopying: true,
      allowModifying: false,
    },
  },
  'unlock-pdf': {
    metadata: unlockMetadata,
    execute: executeUnlock,
    Component: UnlockComponent,
    defaultOptions: { password: '' },
  },
  'ocr-pdf': {
    metadata: ocrPdfMetadata,
    execute: executeOcrPdf,
    Component: OcrPdfComponent,
    defaultOptions: {
      language: 'eng',
      outputFormat: 'searchable-pdf',
      enhanceContrast: true,
    },
  },
  'compare-pdf': {
    metadata: comparePdfMetadata,
    execute: executeComparePdf,
    Component: ComparePdfComponent,
    defaultOptions: {
      mode: 'both',
      sensitivity: 'normal',
    },
  },
  'ai-summary': {
    metadata: aiSummaryMetadata,
    execute: executeAiSummary,
    Component: AiSummaryComponent,
    defaultOptions: { mode: 'executive', userQuestion: '' },
  },
};

// Complete catalog across all 7 categories
export const ALL_TOOLS_METADATA: ToolMetadata[] = [
  // Organize PDF
  mergeMetadata,
  splitMetadata,
  removePagesMetadata,
  extractPagesMetadata,
  organizeMetadata,
  batchPdfMetadata,
  // Edit PDF
  docEditorMetadata,
  rotateMetadata,
  pageNumbersMetadata,
  watermarkMetadata,
  signMetadata,
  // Convert to PDF
  jpgToPdfMetadata,
  wordToPdfMetadata,
  excelToPdfMetadata,
  pptToPdfMetadata,
  // Convert from PDF
  pdfToJpgMetadata,
  pdfToWordMetadata,
  // Optimize PDF
  compressMetadata,
  repairMetadata,
  // PDF Security
  protectMetadata,
  unlockMetadata,
  // PDF Intelligence
  ocrPdfMetadata,
  comparePdfMetadata,
  aiSummaryMetadata,
];

export function getToolMetadata(id: string): ToolMetadata | undefined {
  return ALL_TOOLS_METADATA.find((t) => t.id === id);
}

export function getActiveTool(id: string): ActiveToolDefinition | undefined {
  return ACTIVE_TOOLS[id];
}

export function getToolsByCategory(category: ToolCategory): ToolMetadata[] {
  return ALL_TOOLS_METADATA.filter((t) => t.category === category);
}

export function searchTools(query: string): ToolMetadata[] {
  const q = query.trim().toLowerCase();
  if (!q) return ALL_TOOLS_METADATA;
  return ALL_TOOLS_METADATA.filter(
    (t) =>
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
  );
}
