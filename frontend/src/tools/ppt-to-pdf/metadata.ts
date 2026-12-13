import { ToolMetadata } from '../../registry/types';

export const pptToPdfMetadata: ToolMetadata = {
  id: 'ppt-to-pdf',
  name: 'PowerPoint to PDF',
  category: 'Convert to PDF',
  description: 'Convert PowerPoint PPTX presentations into crisp PDF slides in your browser.',
  iconName: 'Presentation',
  mode: 'client',
  badge: 'New',
  acceptedTypes: [
    '.pptx',
    '.ppt',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
  ],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
};
