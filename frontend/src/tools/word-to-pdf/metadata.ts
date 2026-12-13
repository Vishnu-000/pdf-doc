import { ToolMetadata } from '../../registry/types';

export const wordToPdfMetadata: ToolMetadata = {
  id: 'word-to-pdf',
  name: 'Word to PDF',
  category: 'Convert to PDF',
  description: 'Convert Microsoft Word DOC and DOCX documents to clean, paginated PDF files directly in your browser.',
  iconName: 'FileText',
  mode: 'client',
  badge: 'Fast',
  acceptedTypes: [
    '.docx',
    '.doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
  ],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
};
