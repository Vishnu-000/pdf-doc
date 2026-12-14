import { ToolMetadata } from '../../registry/types';

export const docEditorMetadata: ToolMetadata = {
  id: 'doc-editor',
  name: 'Edit PDF & Word',
  category: 'Edit PDF',
  description:
    'Advanced editor to modify existing PDF text, add annotations, highlights, redactions, drawings & images, or edit Word (.docx) documents and export to DOCX or PDF.',
  iconName: 'Edit3',
  mode: 'client',
  badge: 'New',
  acceptedTypes: [
    'application/pdf',
    '.docx',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
  popular: true,
};
