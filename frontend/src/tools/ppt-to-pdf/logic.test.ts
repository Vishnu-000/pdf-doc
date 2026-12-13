import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { convertPptBufferToPdf } from './logic';

describe('PowerPoint to PDF Tool', () => {
  it('converts a PPTX deck into a multi-slide PDF', async () => {
    const zip = new JSZip();
    zip.file(
      'ppt/presentation.xml',
      `<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst>
      </p:presentation>`
    );
    zip.file(
      'ppt/_rels/presentation.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Target="slides/slide1.xml"/>
      </Relationships>`
    );
    zip.file(
      'ppt/slides/slide1.xml',
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld><p:spTree>
          <p:sp>
            <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Product Roadmap 2026</a:t></a:r></a:p></p:txBody>
          </p:sp>
          <p:sp>
            <p:nvSpPr><p:nvPr/></p:nvSpPr>
            <p:txBody><a:p><a:r><a:t>Client-side PDF intelligence shipped</a:t></a:r></a:p></p:txBody>
          </p:sp>
        </p:spTree></p:cSld>
      </p:sld>`
    );

    const pptxBytes = await zip.generateAsync({ type: 'arraybuffer' });
    const pdfBytes = await convertPptBufferToPdf(pptxBytes, { aspectRatio: '16:9' });

    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);

    const parsed = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
    const page = await parsed.getPage(1);
    const content = await page.getTextContent();
    const text = content.items.map((i: any) => i.str || '').join(' ');

    expect(text).toContain('Product Roadmap 2026');
    expect(text).toContain('Client-side PDF intelligence shipped');
  });
});
