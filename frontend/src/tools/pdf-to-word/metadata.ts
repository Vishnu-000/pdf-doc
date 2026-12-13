import { ToolMetadata } from '../../registry/types';

export const pdfToWordMetadata: ToolMetadata = {
  id: 'pdf-to-word',
  name: 'PDF to Word',
  category: 'Convert from PDF',
  description: 'Convert PDF documents into editable DOCX Word documents with layout-aware paragraph & heading reconstruction.',
  iconName: 'FileText',
  mode: 'client',
  badge: 'Popular',
  acceptedTypes: ['application/pdf'],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
  popular: true,
};
