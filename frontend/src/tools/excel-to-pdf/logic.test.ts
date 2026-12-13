import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { convertExcelBufferToPdf } from './logic';

describe('Excel to PDF Tool', () => {
  it('converts an XLSX workbook into a valid PDF containing sheet data', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/workbook.xml',
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="Revenue Q4" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`
    );
    zip.file(
      'xl/_rels/workbook.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
      </Relationships>`
    );
    zip.file(
      'xl/sharedStrings.xml',
      `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <si><t>Department</t></si>
        <si><t>Revenue</t></si>
        <si><t>Engineering</t></si>
      </sst>`
    );
    zip.file(
      'xl/worksheets/sheet1.xml',
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1">
            <c r="A1" t="s"><v>0</v></c>
            <c r="B1" t="s"><v>1</v></c>
          </row>
          <row r="2">
            <c r="A2" t="s"><v>2</v></c>
            <c r="B2"><v>420000</v></c>
          </row>
        </sheetData>
      </worksheet>`
    );

    const xlsxBytes = await zip.generateAsync({ type: 'arraybuffer' });
    const pdfBytes = await convertExcelBufferToPdf(xlsxBytes, 'report.xlsx', {
      orientation: 'landscape',
      showGridlines: true,
    });

    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);

    const parsed = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
    const page = await parsed.getPage(1);
    const content = await page.getTextContent();
    const text = content.items.map((i: any) => i.str || '').join(' ');

    expect(text).toContain('Revenue Q4');
    expect(text).toContain('Engineering');
    expect(text).toContain('420000');
  });

  it('converts a CSV file into a valid PDF', async () => {
    const csv = 'Name,Score\nAlice,98\nBob,94';
    const bytes = new TextEncoder().encode(csv).buffer;
    const pdfBytes = await convertExcelBufferToPdf(bytes, 'scores.csv');
    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);
  });
});
