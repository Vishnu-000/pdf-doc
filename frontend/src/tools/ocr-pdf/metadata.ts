import { ToolMetadata } from '../../registry/types';

export const ocrPdfMetadata: ToolMetadata = {
  id: 'ocr-pdf',
  name: 'OCR PDF',
  category: 'PDF Intelligence',
  description: 'Recognize text from scanned PDFs and produce searchable PDF documents or plain text files.',
  iconName: 'Eye',
  mode: 'client',
  badge: 'New',
  acceptedTypes: ['application/pdf'],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
};
