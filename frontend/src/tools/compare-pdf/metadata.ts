import { ToolMetadata } from '../../registry/types';

export const comparePdfMetadata: ToolMetadata = {
  id: 'compare-pdf',
  name: 'Compare PDF',
  category: 'PDF Intelligence',
  description: 'Compare two PDF documents side-by-side to detect textual and visual pixel differences with a diff report.',
  iconName: 'GitCompare',
  mode: 'client',
  badge: 'New',
  acceptedTypes: ['application/pdf'],
  allowMultiple: true,
  minFiles: 2,
  maxFiles: 2,
};
