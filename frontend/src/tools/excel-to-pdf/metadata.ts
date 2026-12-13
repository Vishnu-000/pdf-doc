import { ToolMetadata } from '../../registry/types';

export const excelToPdfMetadata: ToolMetadata = {
  id: 'excel-to-pdf',
  name: 'Excel to PDF',
  category: 'Convert to PDF',
  description: 'Turn Microsoft Excel spreadsheets (XLSX, CSV) into clean, paginated PDF tables in your browser.',
  iconName: 'Sheet',
  mode: 'client',
  acceptedTypes: [
    '.xlsx',
    '.xls',
    '.csv',
    '.tsv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv',
  ],
  allowMultiple: false,
  minFiles: 1,
  maxFiles: 1,
};
