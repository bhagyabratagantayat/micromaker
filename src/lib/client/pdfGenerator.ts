'use client';

import 'regenerator-runtime/runtime';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb, StandardFonts } from 'pdf-lib';
import {
  LayoutBlock,
  LayoutResult,
  paginateProject,
} from '@/lib/layout/paginator';
import { sanitizeSvgMarkup } from '@/lib/client/security';
import { DiagramAttachment, FontFamilyId, Project } from '@/types/micro-notes';

const MM_TO_PT = 72 / 25.4; // 2.834645669
const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

interface LoadedFontBundle {
  stdSerif: PDFFont;
  stdSerifBold: PDFFont;
  stdSerifItalic: PDFFont;
  stdSans: PDFFont;
  stdSansBold: PDFFont;
  stdSansItalic: PDFFont;
  stdMono: PDFFont;
  stdMonoBold: PDFFont;
  notoSerif: PDFFont | null;
  notoSans: PDFFont | null;
  notoDevanagari: PDFFont | null;
}

const fontBytesCache = new Map<string, Uint8Array>();

async function fetchFontBytes(url: string): Promise<Uint8Array | null> {
  if (fontBytesCache.has(url)) return fontBytesCache.get(url)!;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    fontBytesCache.set(url, bytes);
    return bytes;
  } catch {
    return null;
  }
}

function hexToRgb(hex: string) {
  const clean = (hex || '#000000').replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return rgb(r || 0, g || 0, b || 0);
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    return rgb(Number.isFinite(r) ? r : 0, Number.isFinite(g) ? g : 0, Number.isFinite(b) ? b : 0);
  }
  return rgb(0, 0, 0);
}

function normalizePdfCharacters(text: string): string {
  return text
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u2010\u2011\u2012\u2212]/g, '-')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/↔/g, '<->')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≈/g, '~')
    .replace(/≠/g, '!=')
    .replace(/⁻¹/g, '^-1')
    .replace(/⁻²/g, '^-2')
    .replace(/⁻³/g, '^-3')
    .replace(/⁰/g, '^0')
    .replace(/¹/g, '^1')
    .replace(/⁴/g, '^4')
    .replace(/⁵/g, '^5')
    .replace(/⁶/g, '^6')
    .replace(/⁷/g, '^7')
    .replace(/⁸/g, '^8')
    .replace(/⁹/g, '^9')
    .replace(/′/g, "'")
    .replace(/″/g, '"');
}

function isPureWinAnsi(text: string): boolean {
  const normalized = normalizePdfCharacters(text);
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (
      code > 0xff &&
      ![0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x20ac, 0x2122].includes(code)
    ) {
      return false;
    }
  }
  return true;
}

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function pickFont(
  text: string,
  family: FontFamilyId,
  bold: boolean,
  italic: boolean,
  fonts: LoadedFontBundle
): PDFFont {
  if (hasDevanagari(text) && fonts.notoDevanagari) {
    return fonts.notoDevanagari;
  }
  if (!isPureWinAnsi(text)) {
    if ((family === 'times' || family === 'georgia') && fonts.notoSerif) return fonts.notoSerif;
    if (fonts.notoSans) return fonts.notoSans;
    if (fonts.notoSerif) return fonts.notoSerif;
  }
  if (family === 'mono') {
    return bold ? fonts.stdMonoBold : fonts.stdMono;
  }
  if (family === 'inter' || family === 'arial') {
    if (bold) return fonts.stdSansBold;
    if (italic) return fonts.stdSansItalic;
    return fonts.stdSans;
  }
  if (bold) return fonts.stdSerifBold;
  if (italic) return fonts.stdSerifItalic;
  return fonts.stdSerif;
}

function safeMeasure(font: PDFFont, text: string, size: number): number {
  try {
    return font.widthOfTextAtSize(text, size);
  } catch {
    return text.length * size * 0.52;
  }
}

function wrapTextToWidth(
  text: string,
  maxWidthPt: number,
  fontSizePt: number,
  family: FontFamilyId,
  bold: boolean,
  italic: boolean,
  fonts: LoadedFontBundle
): string[] {
  const cleanText = normalizePdfCharacters(text);
  const safeMax = Math.max(20, maxWidthPt);
  const out: string[] = [];
  for (const para of cleanText.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      const font = pickFont(candidate, family, bold, italic, fonts);
      if (safeMeasure(font, candidate, fontSizePt) <= safeMax) {
        current = candidate;
      } else {
        if (current) out.push(current);
        // Break oversized single word if needed
        const wFont = pickFont(word, family, bold, italic, fonts);
        if (safeMeasure(wFont, word, fontSizePt) > safeMax) {
          let chunk = '';
          for (const ch of word) {
            if (safeMeasure(wFont, chunk + ch, fontSizePt) > safeMax && chunk) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) out.push(current);
  }
  return out;
}

async function svgToPngBytes(svgMarkup: string, targetWidthPx = 640): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const clean = sanitizeSvgMarkup(svgMarkup);
  const blob = new Blob([clean], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('SVG load failed'));
      i.src = url;
    });
    const ratio = img.height && img.width ? img.height / img.width : 0.4;
    const w = targetWidthPx;
    const h = Math.max(40, Math.round(w * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    canvas.width = 0;
    canvas.height = 0;
    if (!pngBlob) return null;
    return new Uint8Array(await pngBlob.arrayBuffer());
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function embedDiagramImage(
  pdfDoc: PDFDocument,
  diagram: DiagramAttachment
): Promise<PDFImage | null> {
  try {
    if (diagram.type === 'svg' && diagram.svgMarkup) {
      const bytes = await svgToPngBytes(diagram.svgMarkup, 720);
      if (!bytes) return null;
      return await pdfDoc.embedPng(bytes);
    }
    if (!diagram.url) return null;

    let bytes: Uint8Array;
    let isPng = false;
    if (diagram.url.startsWith('data:')) {
      const commaIdx = diagram.url.indexOf(',');
      const meta = diagram.url.slice(0, commaIdx);
      const dataPart = diagram.url.slice(commaIdx + 1);
      if (meta.includes('image/svg+xml')) {
        const svgText = meta.includes(';base64') ? atob(dataPart) : decodeURIComponent(dataPart);
        const png = await svgToPngBytes(svgText, 720);
        return png ? await pdfDoc.embedPng(png) : null;
      }
      isPng = meta.includes('image/png');
      const bin = atob(dataPart);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      const res = await fetch(diagram.url);
      if (!res.ok) return null;
      const cType = res.headers.get('content-type') || '';
      isPng = cType.includes('png');
      bytes = new Uint8Array(await res.arrayBuffer());
    }

    if (isPng || (bytes[0] === 0x89 && bytes[1] === 0x50)) {
      return await pdfDoc.embedPng(bytes);
    }
    return await pdfDoc.embedJpg(bytes);
  } catch {
    return null;
  }
}

function drawSafeLine(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  size: number,
  font: PDFFont,
  color: ReturnType<typeof rgb>,
  align: 'left' | 'center' | 'right' | 'justify',
  availWidthPt: number,
  underline = false
) {
  const safeText = normalizePdfCharacters(text).replace(/\t+/g, ' ');
  let drawX = x;
  const w = safeMeasure(font, safeText, size);
  if (align === 'center') {
    drawX = x + Math.max(0, (availWidthPt - w) / 2);
  } else if (align === 'right') {
    drawX = x + Math.max(0, availWidthPt - w);
  }
  try {
    page.drawText(safeText, { x: drawX, y, size, font, color });
  } catch {
    const asciiFallback = safeText.replace(/[^\x20-\x7E]/g, '?');
    page.drawText(asciiFallback, { x: drawX, y, size, font, color });
  }
  if (underline && safeText.trim()) {
    page.drawLine({
      start: { x: drawX, y: y - 1.2 },
      end: { x: drawX + Math.min(availWidthPt, w), y: y - 1.2 },
      thickness: Math.max(0.5, size * 0.06),
      color,
    });
  }
}

export interface ClientPdfResult {
  pdfBytes: Uint8Array;
  blob: Blob;
  fileName: string;
  fileSize: number;
  pageCount: number;
  sheetMode: 'portrait-a4' | 'two-up-landscape';
  layout: LayoutResult;
  embeddedFonts: string[];
}

export async function generateClientVectorPdf(
  project: Project,
  options: { sheetMode?: 'portrait-a4' | 'two-up-landscape' } = {}
): Promise<ClientPdfResult> {
  const sheetMode = options.sheetMode ?? project.pageSettings.printSheetMode ?? 'portrait-a4';
  const layout = paginateProject(project);
  const ps = project.pageSettings;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle(project.title || 'Apna Micro Notes');
  pdfDoc.setCreator('Apna Micro – Client A4 PDF Engine');
  pdfDoc.setProducer('Apna Micro (pdf-lib)');

  const [stdSerif, stdSerifBold, stdSerifItalic, stdSans, stdSansBold, stdSansItalic, stdMono, stdMonoBold] =
    await Promise.all([
      pdfDoc.embedFont(StandardFonts.TimesRoman),
      pdfDoc.embedFont(StandardFonts.TimesRomanBold),
      pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
      pdfDoc.embedFont(StandardFonts.Helvetica),
      pdfDoc.embedFont(StandardFonts.HelveticaBold),
      pdfDoc.embedFont(StandardFonts.HelveticaOblique),
      pdfDoc.embedFont(StandardFonts.Courier),
      pdfDoc.embedFont(StandardFonts.CourierBold),
    ]);

  // Lazy-load open-licensed Unicode TTFs when needed (cached after first fetch)
  const allText = JSON.stringify({
    title: project.title,
    subject: project.subject,
    entries: (project.entries || []).map((e) => [e.moduleName, e.title, e.questionText, e.answerFormatted, e.answerRaw]),
  });
  const needsUnicode = !isPureWinAnsi(allText);
  const needsDevanagari = hasDevanagari(allText);

  const [serifBytes, sansBytes, devBytes] = await Promise.all([
    needsUnicode ? fetchFontBytes('/fonts/NotoSerif-Regular.ttf') : Promise.resolve(null),
    needsUnicode ? fetchFontBytes('/fonts/NotoSans-Regular.ttf') : Promise.resolve(null),
    needsDevanagari ? fetchFontBytes('/fonts/NotoSansDevanagari-Regular.ttf') : Promise.resolve(null),
  ]);

  const notoSerif = serifBytes ? await pdfDoc.embedFont(serifBytes, { subset: false }).catch(() => null) : null;
  const notoSans = sansBytes ? await pdfDoc.embedFont(sansBytes, { subset: false }).catch(() => null) : null;
  const notoDevanagari = devBytes ? await pdfDoc.embedFont(devBytes, { subset: false }).catch(() => null) : null;

  const fonts: LoadedFontBundle = {
    stdSerif,
    stdSerifBold,
    stdSerifItalic,
    stdSans,
    stdSansBold,
    stdSansItalic,
    stdMono,
    stdMonoBold,
    notoSerif,
    notoSans,
    notoDevanagari,
  };

  const embeddedFonts = [
    'TimesRoman / Helvetica / Courier',
    ...(notoSerif ? ['NotoSerif'] : []),
    ...(notoSans ? ['NotoSans'] : []),
    ...(notoDevanagari ? ['NotoSansDevanagari'] : []),
  ];

  // Pre-embed any diagram images referenced in layout
  const imageCache = new Map<string, PDFImage>();
  for (const page of layout.pages) {
    for (const col of page.columns) {
      for (const block of col.blocks) {
        if (block.kind === 'diagram' && block.diagram && !imageCache.has(block.diagram.id)) {
          const embedded = await embedDiagramImage(pdfDoc, block.diagram);
          if (embedded) imageCache.set(block.diagram.id, embedded);
        }
      }
    }
  }

  const pageWidthPt = (ps.widthMm || 210) * MM_TO_PT || A4_WIDTH_PT;
  const pageHeightPt = (ps.heightMm || 297) * MM_TO_PT || A4_HEIGHT_PT;
  const marginLeftPt = ps.marginLeftMm * MM_TO_PT;
  const marginRightPt = ps.marginRightMm * MM_TO_PT;
  const marginTopPt = ps.marginTopMm * MM_TO_PT;
  const marginBottomPt = ps.marginBottomMm * MM_TO_PT;
  const colGapPt = ps.columnGapMm * MM_TO_PT;
  const colWidthPt = layout.columnWidthMm * MM_TO_PT;
  const headerReservePt = ps.showHeaderTitle ? (layout.headerHeightMm + 1.5) * MM_TO_PT : 0;
  const footerReservePt = ps.showPageNumbers ? (layout.footerHeightMm + 1.5) * MM_TO_PT : 0;

  const accentColor = hexToRgb(ps.printMonochrome ? '#000000' : ps.accentColor);
  const dividerColor = hexToRgb(ps.printMonochrome ? '#000000' : '#A3A3A3');
  const borderNeutral = hexToRgb(ps.printMonochrome ? '#000000' : '#CBD5E1');

  for (const packedPage of layout.pages) {
    const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
    const contentWidthPt = pageWidthPt - marginLeftPt - marginRightPt;

    // Optional Header
    if (ps.showHeaderTitle) {
      const hdrY = pageHeightPt - marginTopPt - 8;
      const hdrFont = pickFont(project.title, project.textStyle.fontFamily, true, false, fonts);
      drawSafeLine(page, project.title, marginLeftPt, hdrY, 8, hdrFont, rgb(0, 0, 0), 'left', contentWidthPt * 0.58);
      const subj = project.subject || 'Apna Micro · A4 Study Sheet';
      const subFont = pickFont(subj, project.textStyle.fontFamily, false, false, fonts);
      drawSafeLine(
        page,
        subj,
        marginLeftPt + contentWidthPt * 0.6,
        hdrY,
        8,
        subFont,
        rgb(0, 0, 0),
        'right',
        contentWidthPt * 0.4
      );
      page.drawLine({
        start: { x: marginLeftPt, y: pageHeightPt - marginTopPt - layout.headerHeightMm * MM_TO_PT },
        end: { x: pageWidthPt - marginRightPt, y: pageHeightPt - marginTopPt - layout.headerHeightMm * MM_TO_PT },
        thickness: 0.6,
        color: dividerColor,
      });
    }

    // Optional Footer
    if (ps.showPageNumbers) {
      const ftrLineY = marginBottomPt + layout.footerHeightMm * MM_TO_PT;
      page.drawLine({
        start: { x: marginLeftPt, y: ftrLineY },
        end: { x: pageWidthPt - marginRightPt, y: ftrLineY },
        thickness: 0.5,
        color: dividerColor,
      });
      const leftLabel = 'Apna Micro · A4 (210 × 297 mm)';
      const rightLabel = `Page ${packedPage.pageNumber} of ${layout.totalPages}`;
      const ftrFont = pickFont(leftLabel, project.textStyle.fontFamily, false, false, fonts);
      drawSafeLine(page, leftLabel, marginLeftPt, marginBottomPt + 3, 7.5, ftrFont, rgb(0.1, 0.1, 0.1), 'left', contentWidthPt * 0.6);
      drawSafeLine(
        page,
        rightLabel,
        marginLeftPt + contentWidthPt * 0.6,
        marginBottomPt + 3,
        7.5,
        ftrFont,
        rgb(0.1, 0.1, 0.1),
        'right',
        contentWidthPt * 0.4
      );
    }

    const colTopY = pageHeightPt - marginTopPt - headerReservePt;
    const colBottomY = marginBottomPt + footerReservePt;

    // Draw Columns & Blocks
    for (let cIdx = 0; cIdx < packedPage.columns.length; cIdx++) {
      const col = packedPage.columns[cIdx];
      const colLeftPt = marginLeftPt + cIdx * (colWidthPt + colGapPt);

      if (ps.showColumnDividers && cIdx < packedPage.columns.length - 1) {
        const divX = colLeftPt + colWidthPt + colGapPt / 2;
        const dividerPt = Math.max(0.3, Math.min(2.5, ps.dividerThicknessPx ?? 0.4)) * 0.75;
        page.drawLine({
          start: { x: divX, y: colTopY },
          end: { x: divX, y: colBottomY },
          thickness: dividerPt,
          color: dividerColor,
        });
      }

      let cursorY = colTopY;
      const groups =
        col.questionGroups && col.questionGroups.length > 0
          ? col.questionGroups
          : [{ entryId: 'flow', questionNumber: '', marks: 8, estimatedHeightPx: 0, exceedsColumnHeight: false, isContinuation: false, blocks: col.blocks }];

      for (let gIdx = 0; gIdx < groups.length; gIdx++) {
        const group = groups[gIdx];
        if (col.questionGroups && col.questionGroups.length > 0 && gIdx > 0 && !group.isContinuation) {
          if (cursorY - 5 > colBottomY) {
            page.drawLine({
              start: { x: colLeftPt, y: cursorY - 1.5 },
              end: { x: colLeftPt + colWidthPt, y: cursorY - 1.5 },
              thickness: 0.45,
              color: hexToRgb(ps.printMonochrome ? '#404040' : '#A3A3A3'),
            });
            cursorY -= ps.removeLineSpace ? 1 : Math.max(2, Math.round((ps.questionSpacingPx ?? 4) * 0.6) * 0.75);
          }
        }

        for (const block of group.blocks) {
          if (cursorY <= colBottomY + 2) break;
          cursorY = renderBlockToPdf(
            page,
            block,
            colLeftPt,
            colWidthPt,
            cursorY,
            colBottomY,
            accentColor,
            borderNeutral,
            Boolean(ps.printMonochrome),
            Boolean(ps.removeLineSpace),
            fonts,
            imageCache
          );
        }

        if (col.questionGroups && col.questionGroups.length > 0 && gIdx < groups.length - 1) {
          cursorY -= ps.removeLineSpace ? 1 : Math.max(1.5, (ps.questionSpacingPx ?? 4) * 0.75);
        }
      }
    }
  }

  let finalPdfBytes = await pdfDoc.save();
  let outputPageCount = layout.totalPages;

  if (sheetMode === 'two-up-landscape') {
    const outDoc = await PDFDocument.create();
    outDoc.registerFontkit(fontkit);
    outDoc.setTitle(`${project.title || 'Apna Micro Notes'} (2-Up A4 Landscape)`);
    outDoc.setCreator('Apna Micro – 2-Up Landscape Imposition');
    outDoc.setProducer('Apna Micro (pdf-lib)');

    const landW = A4_HEIGHT_PT; // 841.89 pt (297 mm)
    const landH = A4_WIDTH_PT;  // 595.28 pt (210 mm)
    const outerMarginPt = 4 * MM_TO_PT;
    const centerGutterPt = 6 * MM_TO_PT;
    const slotW = (landW - outerMarginPt * 2 - centerGutterPt) / 2;
    const slotH = landH - outerMarginPt * 2;
    const scale = Math.min(slotW / pageWidthPt, slotH / pageHeightPt);
    const drawnW = pageWidthPt * scale;
    const drawnH = pageHeightPt * scale;
    const drawY = outerMarginPt + (slotH - drawnH) / 2;
    const leftX = outerMarginPt + (slotW - drawnW) / 2;
    const rightX = outerMarginPt + slotW + centerGutterPt + (slotW - drawnW) / 2;
    const cutX = landW / 2;

    const srcDocBytes = finalPdfBytes;
    const embeddedPortraitPages = await outDoc.embedPdf(
      srcDocBytes,
      Array.from({ length: pdfDoc.getPageCount() }, (_, i) => i)
    );
    for (let idx = 0; idx < embeddedPortraitPages.length; idx += 2) {
      const sheet = outDoc.addPage([landW, landH]);
      sheet.drawPage(embeddedPortraitPages[idx], {
        x: leftX,
        y: drawY,
        xScale: scale,
        yScale: scale,
      });

      if (idx + 1 < embeddedPortraitPages.length) {
        sheet.drawPage(embeddedPortraitPages[idx + 1], {
          x: rightX,
          y: drawY,
          xScale: scale,
          yScale: scale,
        });
      }

      // Symmetric center fold/cut guide line between the two A4 halves
      sheet.drawLine({
        start: { x: cutX, y: outerMarginPt },
        end: { x: cutX, y: landH - outerMarginPt },
        thickness: 0.45,
        color: dividerColor,
      });
    }

    finalPdfBytes = await outDoc.save();
    outputPageCount = outDoc.getPageCount();
  }

  const slug =
    (project.title || 'apna_micro')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'apna_micro';
  const fileName = sheetMode === 'two-up-landscape' ? `${slug}_2up_landscape_A4.pdf` : `${slug}_A4.pdf`;
  const ab = new ArrayBuffer(finalPdfBytes.byteLength);
  new Uint8Array(ab).set(finalPdfBytes);
  const blob = new Blob([ab], { type: 'application/pdf' });

  return {
    pdfBytes: finalPdfBytes,
    blob,
    fileName,
    fileSize: finalPdfBytes.byteLength,
    pageCount: outputPageCount,
    sheetMode,
    layout,
    embeddedFonts,
  };
}

function renderBlockToPdf(
  page: PDFPage,
  block: LayoutBlock,
  colLeftPt: number,
  colWidthPt: number,
  startY: number,
  minY: number,
  accent: ReturnType<typeof rgb>,
  borderNeutral: ReturnType<typeof rgb>,
  printMonochrome: boolean,
  removeLineSpace: boolean,
  fonts: LoadedFontBundle,
  imageCache: Map<string, PDFImage>
): number {
  const s = block.style;
  const padPt = removeLineSpace ? 0 : s.paddingPx * 0.75;
  const marPt = removeLineSpace ? 0 : s.marginPx * 0.75;
  const paraGapPt = removeLineSpace ? 0 : s.paragraphSpacing * 0.75;
  const oxPt = (s.offsetX || 0) * 0.75;
  const oyPt = -(s.offsetY || 0) * 0.75;
  const textColor = hexToRgb(printMonochrome ? '#000000' : s.textColor);

  const availW = Math.max(24, colWidthPt - padPt * 2 - marPt * 2 - 2.5);
  const baseX = colLeftPt + padPt + marPt + 1.25 + oxPt;
  let y = startY - marPt + oyPt;

  const drawWrapped = (
    txt: string,
    fontSizePt: number,
    bold: boolean,
    italic: boolean,
    color: ReturnType<typeof rgb>,
    align: 'left' | 'center' | 'right' | 'justify' = s.textAlign,
    extraLeftPt = 0,
    underline = s.underline
  ) => {
    const lines = wrapTextToWidth(txt, availW - extraLeftPt, fontSizePt, s.fontFamily, bold, italic, fonts);
    const lineStepPt = fontSizePt * s.lineHeight;
    for (const line of lines) {
      if (y - lineStepPt < minY) break;
      const drawY = y - fontSizePt * 0.85;
      const font = pickFont(line || 'A', s.fontFamily, bold, italic, fonts);
      drawSafeLine(page, line, baseX + extraLeftPt, drawY, fontSizePt, font, color, align, availW - extraLeftPt, underline);
      y -= lineStepPt;
    }
  };

  if (block.kind === 'question-header') {
    y -= removeLineSpace ? 0.5 : 1;
    if (block.moduleName) {
      drawWrapped(block.moduleName.toUpperCase(), Math.max(3, s.fontSizePt * 0.85), true, false, accent, 'left', 0, false);
      y -= removeLineSpace ? 0 : 1;
    }
    if (block.title) {
      const tSize = s.fontSizePt >= 12 ? Math.max(7, s.fontSizePt * 0.95) : s.headingSizePt;
      drawWrapped(block.title.toUpperCase(), tSize, true, false, accent, 'left', 0, false);
      y -= removeLineSpace ? 0 : 1;
    }
    if (block.text) {
      const qBold = !printMonochrome || !block.title;
      drawWrapped(block.text, s.fontSizePt, qBold, false, textColor, 'left', 0, false);
    }
    const metaSize = Math.max(3, s.fontSizePt * 0.92);
    if (removeLineSpace) {
      if (y - metaSize * 1.1 >= minY) {
        const mY = y - metaSize * 0.85;
        const mText = `Marks: ${block.marks ?? 8}`;
        const mFont = pickFont(mText, s.fontFamily, false, false, fonts);
        drawSafeLine(page, mText, baseX, mY, metaSize, mFont, textColor, 'left', availW * 0.55);
        drawSafeLine(page, 'Answer:', baseX + availW * 0.5, mY, metaSize, mFont, textColor, 'right', availW * 0.5);
        y -= metaSize * 1.05;
        page.drawLine({
          start: { x: baseX, y: y + 0.5 },
          end: { x: baseX + availW, y: y + 0.5 },
          thickness: 0.35,
          color: borderNeutral,
        });
        y -= 1;
      }
    } else if (y - metaSize * 2.0 >= minY) {
      const mY = y - metaSize * 0.85;
      const mText = `Marks: ${block.marks ?? 8}`;
      const mFont = pickFont(mText, s.fontFamily, !printMonochrome, false, fonts);
      drawSafeLine(page, mText, baseX, mY, metaSize, mFont, textColor, 'left', availW);
      y -= metaSize * 1.15;
      page.drawLine({
        start: { x: baseX, y: y + 1 },
        end: { x: baseX + availW, y: y + 1 },
        thickness: 0.45,
        color: borderNeutral,
      });
      y -= 2;
      const aY = y - metaSize * 0.85;
      const aFont = pickFont('Answer:', s.fontFamily, !printMonochrome, false, fonts);
      drawSafeLine(page, 'Answer:', baseX, aY, metaSize, aFont, textColor, 'left', availW);
      y -= metaSize * 1.15;
      page.drawLine({
        start: { x: baseX, y: y + 1 },
        end: { x: baseX + availW, y: y + 1 },
        thickness: 0.35,
        color: hexToRgb(printMonochrome ? '#B5B5B5' : '#CBD5E1'),
      });
      y -= 1.5;
    }
    return y - paraGapPt;
  }

  if (block.kind === 'continuation-header') {
    const cSize = Math.max(3, s.fontSizePt * 0.88);
    drawWrapped(block.text, cSize, true, true, accent, 'left', 0, false);
    page.drawLine({
      start: { x: baseX, y: y + 1 },
      end: { x: baseX + availW, y: y + 1 },
      thickness: 0.4,
      color: borderNeutral,
    });
    return y - (removeLineSpace ? 1 : 2);
  }

  if (block.kind === 'section-heading') {
    if (!removeLineSpace) y -= 0.75;
    drawWrapped(block.text, s.fontSizePt, true, false, accent, s.textAlign, 0, s.underline);
    return y - (removeLineSpace ? 0 : Math.max(0.75, paraGapPt * 0.6));
  }

  if (block.kind === 'formula') {
    if (printMonochrome || removeLineSpace) {
      if (!removeLineSpace) y -= 0.75;
      drawWrapped(block.text, s.fontSizePt, true, false, textColor, s.textAlign, 0, false);
      return y - (removeLineSpace ? 0 : Math.max(0.75, paraGapPt));
    }
    const startRectY = y;
    const fLines = wrapTextToWidth(block.text, availW - 8, s.fontSizePt, s.fontFamily, true, false, fonts);
    const boxH = fLines.length * (s.fontSizePt * s.lineHeight) + 4;
    if (y - boxH >= minY) {
      page.drawRectangle({
        x: baseX,
        y: startRectY - boxH,
        width: availW,
        height: boxH,
        color: rgb(0.96, 0.96, 0.96),
      });
      page.drawLine({
        start: { x: baseX, y: startRectY },
        end: { x: baseX, y: startRectY - boxH },
        thickness: 1.5,
        color: accent,
      });
      y -= 2;
      drawWrapped(block.text, s.fontSizePt, true, false, textColor, 'left', 5, false);
      y -= 2;
    }
    return y - paraGapPt;
  }

  if (block.kind === 'list-item') {
    drawWrapped(
      block.text,
      s.fontSizePt,
      s.bold,
      s.italic,
      textColor,
      s.textAlign,
      removeLineSpace ? 0 : printMonochrome ? 1 : 4,
      s.underline
    );
    return y - (removeLineSpace ? 0 : Math.max(0.2, paraGapPt * 0.3));
  }

  if (block.kind === 'diagram' && block.diagram) {
    const d = block.diagram;
    const img = imageCache.get(d.id);
    if (img) {
      const wPct = Math.min(100, Math.max(30, d.widthPercent || 85)) / 100;
      const targetW = availW * wPct;
      const scale = targetW / Math.max(1, img.width);
      const targetH = Math.min(160, img.height * scale);
      const drawW = img.width * (targetH / Math.max(1, img.height));
      if (y - targetH - 8 >= minY) {
        const alignX =
          d.align === 'left'
            ? baseX
            : d.align === 'right'
              ? baseX + (availW - drawW)
              : baseX + (availW - drawW) / 2;
        page.drawImage(img, {
          x: alignX + (d.offsetX || 0) * 0.75,
          y: y - targetH - (d.offsetY || 0) * 0.75,
          width: drawW,
          height: targetH,
        });
        y -= targetH + 4;
      }
    }
    if (d.caption) {
      const cSize = Math.max(5, s.fontSizePt * 0.84);
      drawWrapped(d.caption, cSize, false, true, textColor, 'center', 0, false);
    }
    return y - 4;
  }

  drawWrapped(block.text, s.fontSizePt, s.bold, s.italic, textColor, s.textAlign, 0, s.underline);
  return y - paraGapPt;
}
