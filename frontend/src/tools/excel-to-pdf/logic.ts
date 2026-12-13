import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb, PDFPage } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import {
  parseXml,
  findDescendants,
  findChild,
  collectText,
  wrapTextToLines,
  sanitizeWinAnsi,
} from '../../lib/office-utils';

export interface ExcelToPdfOptions {
  orientation: 'landscape' | 'portrait';
  pageSize: 'a4' | 'letter';
  showGridlines: boolean;
}

interface ParsedSheet {
  name: string;
  rows: string[][];
}

function colLettersToIndex(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

async function parseXlsxSheets(bytes: Uint8Array): Promise<ParsedSheet[]> {
  const zip = await JSZip.loadAsync(bytes);

  // 1. Parse shared strings
  const sharedStrings: string[] = [];
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const ssRoot = parseXml(ssXml);
    const siNodes = findDescendants(ssRoot, 'si');
    for (const si of siNodes) {
      sharedStrings.push(collectText(si));
    }
  }

  // 2. Resolve sheet names and paths
  const sheetTargets: { name: string; path: string }[] = [];
  const wbFile = zip.file('xl/workbook.xml');
  const wbRelsFile = zip.file('xl/_rels/workbook.xml.rels');

  const relMap: Record<string, string> = {};
  if (wbRelsFile) {
    const relRoot = parseXml(await wbRelsFile.async('string'));
    for (const rel of findDescendants(relRoot, 'Relationship')) {
      const id = rel.attrs['Id'];
      const target = rel.attrs['Target'];
      if (id && target) {
        relMap[id] = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
      }
    }
  }

  if (wbFile) {
    const wbRoot = parseXml(await wbFile.async('string'));
    const sheetNodes = findDescendants(wbRoot, 'sheet');
    sheetNodes.forEach((sn, idx) => {
      const name = sn.attrs['name'] || `Sheet ${idx + 1}`;
      const rId = sn.attrs['id'] || sn.attrs['r:id'] || '';
      const resolvedPath = relMap[rId] || `xl/worksheets/sheet${idx + 1}.xml`;
      sheetTargets.push({ name, path: resolvedPath });
    });
  }

  if (sheetTargets.length === 0) {
    const wsFiles = Object.keys(zip.files)
      .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
      .sort();
    wsFiles.forEach((path, idx) => sheetTargets.push({ name: `Sheet ${idx + 1}`, path }));
  }

  if (sheetTargets.length === 0) {
    throw new Error('No worksheets found inside XLSX file.');
  }

  const sheets: ParsedSheet[] = [];
  for (const target of sheetTargets) {
    const wsFile = zip.file(target.path);
    if (!wsFile) continue;

    const wsRoot = parseXml(await wsFile.async('string'));
    const rowNodes = findDescendants(wsRoot, 'row');
    const parsedRows: string[][] = [];
    let maxColCount = 0;

    for (const rNode of rowNodes) {
      const cellNodes = rNode.children.filter((c) => c.localName === 'c');
      const rowArr: string[] = [];

      cellNodes.forEach((cNode, fallbackIdx) => {
        const ref = cNode.attrs['r'] || '';
        const colMatch = ref.match(/^([A-Z]+)/i);
        const colIdx = colMatch ? colLettersToIndex(colMatch[1].toUpperCase()) : fallbackIdx;

        const type = cNode.attrs['t'] || '';
        const vNode = findChild(cNode, 'v');
        const isNode = findChild(cNode, 'is');
        let value = '';

        if (type === 's' && vNode) {
          const idx = parseInt(collectText(vNode), 10);
          value = sharedStrings[idx] ?? '';
        } else if (type === 'inlineStr' && isNode) {
          value = collectText(isNode);
        } else if (type === 'b' && vNode) {
          value = collectText(vNode) === '1' ? 'TRUE' : 'FALSE';
        } else if (vNode) {
          value = collectText(vNode);
        }

        while (rowArr.length <= colIdx) rowArr.push('');
        rowArr[colIdx] = value.trim();
        maxColCount = Math.max(maxColCount, rowArr.length);
      });

      if (rowArr.some((c) => c.length > 0)) {
        parsedRows.push(rowArr);
      }
    }

    // Normalize rectangular row widths
    const normalized = parsedRows.map((r) => {
      const padded = [...r];
      while (padded.length < maxColCount) padded.push('');
      return padded;
    });

    sheets.push({
      name: target.name,
      rows: normalized.length > 0 ? normalized : [['(Empty worksheet)']],
    });
  }

  return sheets;
}

/**
 * Converts an XLSX or CSV/TSV buffer into a paginated PDF table document.
 */
export async function convertExcelBufferToPdf(
  buffer: ArrayBuffer | ArrayBufferLike,
  fileName: string,
  options: Partial<ExcelToPdfOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const orientation = options.orientation || 'landscape';
  const pageSize = options.pageSize || 'a4';
  const showGridlines = options.showGridlines ?? true;

  const baseDims: [number, number] = pageSize === 'letter' ? [612, 792] : [595.28, 841.89];
  const [pageW, pageH] =
    orientation === 'landscape' ? [baseDims[1], baseDims[0]] : [baseDims[0], baseDims[1]];
  const margin = 36;
  const contentWidth = pageW - margin * 2;

  const bytes = new Uint8Array(buffer);
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;

  let sheets: ParsedSheet[];
  if (isZip) {
    onProgress?.(25, 'Reading Excel workbook and sheets...');
    sheets = await parseXlsxSheets(bytes);
  } else if (/\.(csv|tsv|txt)$/i.test(fileName) || !fileName.toLowerCase().endsWith('.xls')) {
    onProgress?.(25, 'Parsing delimited spreadsheet rows...');
    const text = new TextDecoder('utf-8').decode(bytes);
    const delimiter = fileName.toLowerCase().endsWith('.tsv') ? '\t' : ',';
    const rows = parseCsvRows(text, delimiter);
    sheets = [{ name: fileName.replace(/\.[^/.]+$/, ''), rows: rows.length ? rows : [['(Empty sheet)']] }];
  } else {
    throw new Error('Legacy binary .xls files are not supported in-browser. Please save as .xlsx or .csv.');
  }

  onProgress?.(55, 'Rendering spreadsheet tables to PDF...');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
    const sheet = sheets[sIdx];
    const numCols = Math.max(...sheet.rows.map((r) => r.length), 1);

    // Proportional column widths based on max text length per column
    const colWeights = Array.from({ length: numCols }, (_, c) => {
      let maxLen = 6;
      for (let r = 0; r < Math.min(sheet.rows.length, 40); r++) {
        maxLen = Math.max(maxLen, (sheet.rows[r][c] || '').length);
      }
      return Math.min(35, maxLen);
    });
    const totalWeight = colWeights.reduce((a, b) => a + b, 0) || numCols;
    const colWidths = colWeights.map((w) => (w / totalWeight) * contentWidth);

    const fontSize = numCols > 10 ? 7.5 : numCols > 6 ? 8.5 : 9.5;
    const lineH = fontSize * 1.35;

    let page: PDFPage = pdfDoc.addPage([pageW, pageH]);
    let y = pageH - margin;

    const drawSheetHeader = (pg: PDFPage, continuation: boolean) => {
      const title = continuation
        ? `${sanitizeWinAnsi(sheet.name)} (continued)`
        : sanitizeWinAnsi(sheet.name);
      pg.drawText(title, {
        x: margin,
        y: pageH - margin - 12,
        size: 12,
        font: fontBold,
        color: rgb(0.1, 0.14, 0.22),
      });
    };

    drawSheetHeader(page, false);
    y -= 26;

    for (let rIdx = 0; rIdx < sheet.rows.length; rIdx++) {
      const row = sheet.rows[rIdx];
      const isHeader = rIdx === 0;
      const cellFont = isHeader ? fontBold : fontRegular;

      const wrappedCells = Array.from({ length: numCols }, (_, cIdx) => {
        const raw = sanitizeWinAnsi(row[cIdx] || '');
        return wrapTextToLines(raw, cellFont, fontSize, Math.max(20, colWidths[cIdx] - 8));
      });
      const maxLines = Math.max(...wrappedCells.map((c) => c.length), 1);
      const rowHeight = maxLines * lineH + 8;

      if (y - rowHeight < margin + 16) {
        page = pdfDoc.addPage([pageW, pageH]);
        drawSheetHeader(page, true);
        y = pageH - margin - 26;
      }

      let curX = margin;
      for (let cIdx = 0; cIdx < numCols; cIdx++) {
        const w = colWidths[cIdx];
        if (isHeader || showGridlines) {
          page.drawRectangle({
            x: curX,
            y: y - rowHeight,
            width: w,
            height: rowHeight,
            color: isHeader ? rgb(0.93, 0.95, 0.98) : rIdx % 2 === 0 ? rgb(0.99, 0.995, 1) : rgb(1, 1, 1),
            borderColor: showGridlines ? rgb(0.84, 0.87, 0.92) : undefined,
            borderWidth: showGridlines ? 0.6 : 0,
          });
        }

        const lines = wrappedCells[cIdx];
        lines.forEach((ln, lIdx) => {
          page.drawText(ln, {
            x: curX + 4,
            y: y - 5 - fontSize - lIdx * lineH,
            size: fontSize,
            font: cellFont,
            color: isHeader ? rgb(0.08, 0.12, 0.2) : rgb(0.2, 0.24, 0.3),
          });
        });
        curX += w;
      }
      y -= rowHeight;
    }
  }

  // Footer page numbers
  const pages = pdfDoc.getPages();
  pages.forEach((pg, idx) => {
    const label = `Page ${idx + 1} of ${pages.length}`;
    const lw = fontRegular.widthOfTextAtSize(label, 8);
    pg.drawText(label, {
      x: (pageW - lw) / 2,
      y: 16,
      size: 8,
      font: fontRegular,
      color: rgb(0.55, 0.6, 0.68),
    });
  });

  onProgress?.(95, 'Finalizing PDF...');
  return await pdfDoc.save();
}

export async function executeExcelToPdf(
  files: File[],
  options: ExcelToPdfOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select an Excel (.xlsx) or CSV file to convert');
  }

  const file = files[0];
  onProgress({ percentage: 15, message: 'Reading spreadsheet...' });
  const buffer = await readFileAsArrayBuffer(file);

  const pdfBytes = await convertExcelBufferToPdf(buffer, file.name, options, (pct, msg) => {
    onProgress({ percentage: pct, message: msg });
  });

  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Spreadsheet converted to PDF!' });

  return {
    blob,
    filename: `${file.name.replace(/\.[^/.]+$/, '')}.pdf`,
    mimeType: 'application/pdf',
    stats: {
      originalSize: file.size,
      outputSize: blob.size,
    },
  };
}
