import { ToolMetadata } from '../../registry/types';

export const batchPdfMetadata: ToolMetadata = {
  id: 'batch-pdf',
  name: 'Batch Process PDFs',
  category: 'Organize PDF',
  description: 'Apply compression, rotation, watermarks, page numbers, or password protection to dozens of PDFs in bulk.',
  iconName: 'Layers',
  mode: 'client',
  badge: 'New',
  acceptedTypes: ['application/pdf'],
  allowMultiple: true,
  minFiles: 1,
  maxFiles: 50,
};
