import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { ToolExecutionProgress, ToolExecutionResult } from '../../registry/types';
import { readFileAsArrayBuffer } from '../../lib/file-utils';
import {
  parseXml,
  findDescendants,
  findChild,
  collectText,
  wrapTextToLines,
} from '../../lib/office-utils';

export interface PptToPdfOptions {
  aspectRatio: '16:9' | '4:3';
  includeSlideNumbers: boolean;
}

interface ParsedSlide {
  slideNumber: number;
  title: string;
  bullets: string[];
  images: Uint8Array[];
}

async function parsePptxSlides(bytes: Uint8Array): Promise<ParsedSlide[]> {
  const zip = await JSZip.loadAsync(bytes);

  const slidePaths: string[] = [];
  const presFile = zip.file('ppt/presentation.xml');
  const presRelsFile = zip.file('ppt/_rels/presentation.xml.rels');

  const relMap: Record<string, string> = {};
  if (presRelsFile) {
    const relRoot = parseXml(await presRelsFile.async('string'));
    for (const rel of findDescendants(relRoot, 'Relationship')) {
      const id = rel.attrs['Id'];
      const target = rel.attrs['Target'];
      if (id && target) {
        relMap[id] = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`;
      }
    }
  }

  if (presFile) {
    const presRoot = parseXml(await presFile.async('string'));
    const sldIds = findDescendants(presRoot, 'sldId');
    for (const s of sldIds) {
      const rId = s.attrs['id'] || s.attrs['r:id'] || '';
      if (relMap[rId]) slidePaths.push(relMap[rId]);
    }
  }

  if (slidePaths.length === 0) {
    const found = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/slide(\d+)/i)?.[1] || '0', 10);
        return na - nb;
      });
    slidePaths.push(...found);
  }

  if (slidePaths.length === 0) {
    throw new Error('No slides found inside PPTX presentation.');
  }

  const slides: ParsedSlide[] = [];
  for (let idx = 0; idx < slidePaths.length; idx++) {
    const path = slidePaths[idx];
    const file = zip.file(path);
    if (!file) continue;

    const root = parseXml(await file.async('string'));
    const shapes = findDescendants(root, 'sp');

    let title = '';
    const bullets: string[] = [];

    for (const sp of shapes) {
      const nvSpPr = findChild(sp, 'nvSpPr');
      const nvPr = nvSpPr ? findChild(nvSpPr, 'nvPr') : undefined;
      const ph = nvPr ? findChild(nvPr, 'ph') : undefined;
      const phType = (ph?.attrs['type'] || '').toLowerCase();

      const txBody = findChild(sp, 'txBody');
      if (!txBody) continue;
      const paragraphs = findDescendants(txBody, 'p')
        .map((p) => findDescendants(p, 't').map((t) => collectText(t)).join('').trim())
        .filter((t) => t.length > 0);

      if (paragraphs.length === 0) continue;

      if (!title && (phType === 'title' || phType === 'ctrtitle')) {
        title = paragraphs.join(' ');
      } else {
        bullets.push(...paragraphs);
      }
    }

    if (!title && bullets.length > 0) {
      title = bullets.shift() || `Slide ${idx + 1}`;
    }

    // Embedded images on slide
    const images: Uint8Array[] = [];
    const slideName = path.split('/').pop() || '';
    const slideRelsPath = `ppt/slides/_rels/${slideName}.rels`;
    const slideRelsFile = zip.file(slideRelsPath);
    if (slideRelsFile) {
      const relRoot = parseXml(await slideRelsFile.async('string'));
      for (const rel of findDescendants(relRoot, 'Relationship')) {
        const target = rel.attrs['Target'] || '';
        if (/\.(png|jpe?g)$/i.test(target)) {
          const clean = target.replace(/^\.\.\//, 'ppt/');
          const imgFile = zip.file(clean) || zip.file(target.replace(/^\//, ''));
          if (imgFile) {
            images.push(await imgFile.async('uint8array'));
          }
        }
      }
    }

    slides.push({
      slideNumber: idx + 1,
      title: title || `Slide ${idx + 1}`,
      bullets,
      images,
    });
  }

  return slides;
}

export async function convertPptBufferToPdf(
  buffer: ArrayBuffer | ArrayBufferLike,
  options: Partial<PptToPdfOptions> = {},
  onProgress?: (pct: number, msg: string) => void
): Promise<Uint8Array> {
  const aspectRatio = options.aspectRatio || '16:9';
  const includeSlideNumbers = options.includeSlideNumbers ?? true;
  const [slideW, slideH] = aspectRatio === '16:9' ? [960, 540] : [720, 540];

  const bytes = new Uint8Array(buffer);
  const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) {
    throw new Error('Legacy binary .ppt files are not supported in-browser. Please save as .pptx.');
  }

  onProgress?.(25, 'Extracting PowerPoint slides and media...');
  const slides = await parsePptxSlides(bytes);

  onProgress?.(55, 'Rendering slides to PDF...');
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  for (const slide of slides) {
    const page = pdfDoc.addPage([slideW, slideH]);

    // Clean slide background & top accent bar
    page.drawRectangle({ x: 0, y: 0, width: slideW, height: slideH, color: rgb(0.99, 0.995, 1) });
    page.drawRectangle({ x: 0, y: slideH - 10, width: slideW, height: 10, color: rgb(0.85, 0.22, 0.21) });

    // Title
    const margin = 52;
    const contentWidth = slide.images.length > 0 ? (slideW - margin * 2) * 0.58 : slideW - margin * 2;
    const titleLines = wrapTextToLines(slide.title, fontBold, 26, slideW - margin * 2);
    let y = slideH - 58;
    for (const tl of titleLines.slice(0, 2)) {
      page.drawText(tl, {
        x: margin,
        y,
        size: 26,
        font: fontBold,
        color: rgb(0.08, 0.12, 0.2),
      });
      y -= 34;
    }

    // Divider line
    page.drawRectangle({
      x: margin,
      y: y + 8,
      width: slideW - margin * 2,
      height: 1.5,
      color: rgb(0.88, 0.9, 0.94),
    });
    y -= 20;

    // Bullets / content
    for (const b of slide.bullets) {
      const lines = wrapTextToLines(`* ${b}`, fontRegular, 15, contentWidth);
      for (const ln of lines) {
        if (y < 48) break;
        page.drawText(ln, {
          x: margin,
          y,
          size: 15,
          font: fontRegular,
          color: rgb(0.2, 0.24, 0.32),
        });
        y -= 22;
      }
      y -= 6;
    }

    // Embedded slide image (right pane if present)
    if (slide.images.length > 0) {
      const imgBytes = slide.images[0];
      try {
        const isPng = imgBytes[0] === 0x89 && imgBytes[1] === 0x50;
        const embedded = isPng ? await pdfDoc.embedPng(imgBytes) : await pdfDoc.embedJpg(imgBytes);
        const boxW = (slideW - margin * 2) * 0.36;
        const boxH = slideH - 170;
        const scale = Math.min(boxW / embedded.width, boxH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        page.drawImage(embedded, {
          x: slideW - margin - drawW,
          y: (slideH - 60 - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      } catch {
        // Skip unsupported image
      }
    }

    if (includeSlideNumbers) {
      const label = `Slide ${slide.slideNumber} / ${slides.length}`;
      const lw = fontRegular.widthOfTextAtSize(label, 10);
      page.drawText(label, {
        x: slideW - margin - lw,
        y: 20,
        size: 10,
        font: fontRegular,
        color: rgb(0.5, 0.55, 0.62),
      });
    }
  }

  onProgress?.(95, 'Finalizing PDF presentation...');
  return await pdfDoc.save();
}

export async function executePptToPdf(
  files: File[],
  options: PptToPdfOptions,
  onProgress: (p: ToolExecutionProgress) => void
): Promise<ToolExecutionResult> {
  if (files.length === 0) {
    throw new Error('Please select a PowerPoint (.pptx) file to convert');
  }

  const file = files[0];
  onProgress({ percentage: 15, message: 'Reading presentation...' });
  const buffer = await readFileAsArrayBuffer(file);

  const pdfBytes = await convertPptBufferToPdf(buffer, options, (pct, msg) => {
    onProgress({ percentage: pct, message: msg });
  });

  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  onProgress({ percentage: 100, message: 'Presentation converted to PDF!' });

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
