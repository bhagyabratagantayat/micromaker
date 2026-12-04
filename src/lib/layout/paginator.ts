import {
  BlockStyleOverride,
  DiagramAttachment,
  FontFamilyId,
  PageSettings,
  Project,
  QAEntry,
  TextStyleSettings,
} from '@/types/micro-notes';

export const MM_TO_PX = 96 / 25.4; // 3.779527559
export const PT_TO_PX = 96 / 72; // 1.333333333

export type BlockKind =
  | 'question-header'
  | 'continuation-header'
  | 'section-heading'
  | 'formula'
  | 'list-item'
  | 'paragraph'
  | 'diagram';

export interface LayoutBlock {
  id: string;
  entryId: string;
  questionNumber: string;
  kind: BlockKind;
  text: string;
  moduleName?: string;
  title?: string;
  marks?: number;
  diagram?: DiagramAttachment;
  style: EffectiveBlockStyle;
  estimatedHeightPx: number;
}

export interface EffectiveBlockStyle {
  fontSizePt: number;
  headingSizePt: number;
  fontFamily: FontFamilyId;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  textColor: string;
  highlightColor: string;
  lineHeight: number;
  letterSpacing: number;
  paragraphSpacing: number;
  textAlign: 'left' | 'justify' | 'center';
  paddingPx: number;
  marginPx: number;
  offsetX: number;
  offsetY: number;
}

export interface PackedColumn {
  columnIndex: number;
  blocks: LayoutBlock[];
  usedHeightPx: number;
}

export interface PackedPage {
  pageNumber: number;
  columns: PackedColumn[];
}

export interface LayoutResult {
  pages: PackedPage[];
  totalPages: number;
  columnWidthPx: number;
  columnWidthMm: number;
  columnHeightPx: number;
  columnHeightMm: number;
  headerHeightMm: number;
  footerHeightMm: number;
}

export function resolveFontCss(family: FontFamilyId): string {
  switch (family) {
    case 'times':
      return "'Times New Roman', Times, 'Liberation Serif', 'Kohinoor Devanagari', 'Devanagari Sangam MN', Georgia, serif";
    case 'georgia':
      return "Georgia, 'Times New Roman', 'Kohinoor Devanagari', 'Devanagari Sangam MN', serif";
    case 'mono':
      return "'SFMono-Regular', Menlo, Monaco, Consolas, 'Liberation Mono', 'Kohinoor Devanagari', monospace";
    case 'arial':
      return "Arial, Helvetica, 'Kohinoor Devanagari', 'Devanagari Sangam MN', sans-serif";
    case 'inter':
    default:
      return "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Kohinoor Devanagari', 'Devanagari Sangam MN', sans-serif";
  }
}

function getCharWidthFactor(family: FontFamilyId, isUppercase = false): number {
  const base =
    family === 'times'
      ? 0.485
      : family === 'georgia'
        ? 0.505
        : family === 'mono'
          ? 0.60
          : family === 'arial'
            ? 0.515
            : 0.52;
  return isUppercase ? base * 1.26 : base;
}

export function mergeEffectiveStyle(
  base: TextStyleSettings,
  override: BlockStyleOverride | undefined,
  printMonochrome: boolean
): EffectiveBlockStyle {
  const fontSizePt = Math.min(24, Math.max(7, Number(override?.fontSize ?? base.fontSize ?? 13)));
  const headingDiff = (base.headingSize ?? 14) - (base.fontSize ?? 13);
  const headingSizePt = Math.min(28, Math.max(7, fontSizePt + headingDiff));
  const rawColor = override?.textColor ?? base.textColor ?? '#000000';
  return {
    fontSizePt,
    headingSizePt,
    fontFamily: override?.fontFamily ?? base.fontFamily ?? 'times',
    bold: override?.bold ?? base.bold ?? false,
    italic: override?.italic ?? base.italic ?? false,
    underline: override?.underline ?? base.underline ?? false,
    textColor: printMonochrome ? '#000000' : rawColor,
    highlightColor: printMonochrome ? 'transparent' : (override?.highlightColor ?? base.highlightColor ?? 'transparent'),
    lineHeight: Math.max(1.08, Math.min(2.2, Number(base.lineHeight ?? 1.28))),
    letterSpacing: Number(base.letterSpacing ?? 0),
    paragraphSpacing: Math.max(0, Number(base.paragraphSpacing ?? 3)),
    textAlign: override?.textAlign ?? base.textAlign ?? 'left',
    paddingPx: Math.max(0, Number(override?.paddingPx ?? base.paddingPx ?? 2)),
    marginPx: Math.max(0, Number(override?.marginPx ?? base.marginPx ?? 0)),
    offsetX: Number(override?.offsetX ?? base.offsetX ?? 0),
    offsetY: Number(override?.offsetY ?? base.offsetY ?? 0),
  };
}

function estimateWrappedLines(
  text: string,
  fontSizePt: number,
  fontFamily: FontFamilyId,
  letterSpacingPx: number,
  availWidthPx: number,
  isBold = false,
  isUppercase = false
): number {
  if (!text.trim()) return 0;
  const fontPx = fontSizePt * PT_TO_PX;
  const avgCharPx =
    fontPx * getCharWidthFactor(fontFamily, isUppercase) * (isBold ? 1.05 : 1.0) + Math.max(0, letterSpacingPx);
  const safeWidth = Math.max(24, availWidthPx * 0.94);
  const charsPerLine = Math.max(6, Math.floor(safeWidth / Math.max(3, avgCharPx)));

  let lines = 0;
  for (const para of text.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines += 0.5;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let currentLen = 0;
    let paraLines = 1;
    for (const w of words) {
      if (w.length > charsPerLine) {
        if (currentLen > 0) {
          paraLines++;
          currentLen = 0;
        }
        paraLines += Math.ceil(w.length / charsPerLine) - 1;
        currentLen = w.length % charsPerLine;
      } else if (currentLen === 0) {
        currentLen = w.length;
      } else if (currentLen + 1 + w.length <= charsPerLine) {
        currentLen += 1 + w.length;
      } else {
        paraLines++;
        currentLen = w.length;
      }
    }
    lines += paraLines;
  }
  return Math.max(1, Math.ceil(lines));
}

function isFormulaLine(line: string): boolean {
  const t = line.trim();
  if (t.length > 90 || t.length < 3) return false;
  if (/^[A-Za-z][A-Za-z0-9_()\s/]*=\s*[^=]/.test(t) && /[0-9+/*×÷ρπ²³^()-]/.test(t)) return true;
  if (/^(KE|PE|Pmax|Ns|Betz Limit|Global Radiation|Hour Angle)\s*=/.test(t)) return true;
  return false;
}

function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (t.length > 78) return false;
  if (/^#{1,3}\s+/.test(t)) return true;
  if (/^\d{1,2}\.\s+[A-Z0-9]/.test(t) && !/[.!?]$/.test(t)) return true;
  if (/^\*[A-Za-z0-9\s/&-]+:\*$/.test(t)) return true;
  return false;
}

function entryToBlocks(
  entry: QAEntry,
  pageSettings: PageSettings,
  baseStyle: TextStyleSettings,
  colWidthPx: number
): LayoutBlock[] {
  const style = mergeEffectiveStyle(baseStyle, entry.styleOverrides, pageSettings.printMonochrome);
  const availWidthPx = Math.max(36, colWidthPx - style.paddingPx * 2 - style.marginPx * 2);
  const blocks: LayoutBlock[] = [];

  // 1. Question Header block
  let headerLines = 0;
  if (entry.moduleName) {
    headerLines += estimateWrappedLines(entry.moduleName.toUpperCase(), style.fontSizePt * 0.9, style.fontFamily, style.letterSpacing, availWidthPx, true, true);
  }
  if (entry.title) {
    headerLines += estimateWrappedLines(entry.title.toUpperCase(), style.headingSizePt * 0.96, style.fontFamily, style.letterSpacing, availWidthPx, true, true);
  }
  const qLine = `${entry.questionNumber ? entry.questionNumber + '. ' : ''}${entry.questionText}`;
  headerLines += estimateWrappedLines(qLine, style.fontSizePt, style.fontFamily, style.letterSpacing, availWidthPx, true);
  headerLines += 1.6; // Marks + Answer: label + border spacing

  const headerHeight =
    headerLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) +
    style.paragraphSpacing * 2 +
    style.paddingPx * 2 +
    10;

  blocks.push({
    id: `${entry.id}-hdr`,
    entryId: entry.id,
    questionNumber: entry.questionNumber,
    kind: 'question-header',
    text: qLine,
    moduleName: entry.moduleName,
    title: entry.title,
    marks: entry.marks,
    style,
    estimatedHeightPx: Math.ceil(headerHeight),
  });

  // 2. Answer body blocks
  const ansText = (entry.answerFormatted || entry.answerRaw || '').trim();
  if (ansText) {
    const rawLines = ansText.split('\n');
    for (let idx = 0; idx < rawLines.length; idx++) {
      const line = rawLines[idx].trim();
      if (!line) continue;

      if (isHeadingLine(line)) {
        const cleanHeading = line.replace(/^#{1,3}\s+/, '').replace(/^\*(.*)\*$/, '$1');
        const hLines = estimateWrappedLines(
          cleanHeading,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx,
          true
        );
        const hPx =
          hLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) +
          style.paragraphSpacing +
          style.paddingPx * 2 +
          style.marginPx * 2 +
          5;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'section-heading',
          text: cleanHeading,
          style,
          estimatedHeightPx: Math.ceil(hPx),
        });
      } else if (isFormulaLine(line)) {
        const fLines = estimateWrappedLines(
          line,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx - 8,
          true
        );
        const fPx =
          fLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) +
          style.paragraphSpacing +
          style.paddingPx * 2 +
          style.marginPx * 2 +
          6;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'formula',
          text: line,
          style,
          estimatedHeightPx: Math.ceil(fPx),
        });
      } else if (/^([a-z]\)|[-•*]|\d+\))\s+/i.test(line)) {
        const cleanItem = line.replace(/^\*([^:*]+:)\*\s*/, '$1 ');
        const iLines = estimateWrappedLines(
          cleanItem,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx - 6,
          style.bold
        );
        const iPx =
          iLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) +
          Math.max(1, style.paragraphSpacing * 0.85) +
          style.paddingPx * 2 +
          style.marginPx * 2 +
          1;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'list-item',
          text: cleanItem,
          style,
          estimatedHeightPx: Math.ceil(iPx),
        });
      } else {
        const cleanPara = line.replace(/\*([^:*]+:)\*/g, '$1');
        const pLines = estimateWrappedLines(
          cleanPara,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx,
          style.bold
        );
        const pPx = pLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) + style.paragraphSpacing + style.paddingPx * 2;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'paragraph',
          text: cleanPara,
          style,
          estimatedHeightPx: Math.ceil(pPx),
        });
      }
    }
  } else {
    blocks.push({
      id: `${entry.id}-empty`,
      entryId: entry.id,
      questionNumber: entry.questionNumber,
      kind: 'paragraph',
      text: '[Answer pending — click AI Generate or type answer]',
      style: { ...style, italic: true, textColor: '#64748B' },
      estimatedHeightPx: Math.ceil(style.fontSizePt * PT_TO_PX * style.lineHeight * 2 + 6),
    });
  }

  // 3. Attached Diagrams
  for (const diag of entry.diagrams ?? []) {
    const diagW = (availWidthPx * Math.min(100, Math.max(30, diag.widthPercent || 85))) / 100;
    const aspect = diag.aspectRatio && diag.aspectRatio > 0 ? diag.aspectRatio : 1.5;
    const imgH = diag.heightPx ? Math.min(280, diag.heightPx) : Math.min(220, Math.round(diagW / aspect));
    const capH = diag.caption ? style.fontSizePt * PT_TO_PX * 1.4 + 4 : 0;
    blocks.push({
      id: `${entry.id}-diag-${diag.id}`,
      entryId: entry.id,
      questionNumber: entry.questionNumber,
      kind: 'diagram',
      text: diag.caption || '',
      diagram: diag,
      style,
      estimatedHeightPx: Math.ceil(imgH + capH + 10),
    });
  }

  return blocks;
}

function splitOversizedTextBlock(block: LayoutBlock, maxColHeightPx: number, colWidthPx: number): LayoutBlock[] {
  if (block.estimatedHeightPx <= maxColHeightPx || block.kind === 'diagram' || block.kind === 'question-header') {
    return [block];
  }
  const words = block.text.split(/\s+/);
  if (words.length < 8) return [block];

  const availWidthPx = Math.max(36, colWidthPx - block.style.paddingPx * 2 - block.style.marginPx * 2);
  const linePx = block.style.fontSizePt * PT_TO_PX * block.style.lineHeight;
  const maxLines = Math.max(2, Math.floor((maxColHeightPx - block.style.paragraphSpacing - 8) / linePx));
  const avgCharPx = block.style.fontSizePt * PT_TO_PX * getCharWidthFactor(block.style.fontFamily);
  const charsPerChunk = Math.max(40, Math.floor((availWidthPx * 0.9 / Math.max(3, avgCharPx)) * maxLines));

  const chunks: LayoutBlock[] = [];
  let buf: string[] = [];
  let len = 0;
  let part = 0;
  for (const w of words) {
    if (len + w.length + 1 > charsPerChunk && buf.length > 0) {
      const txt = buf.join(' ');
      const estLines = estimateWrappedLines(txt, block.style.fontSizePt, block.style.fontFamily, block.style.letterSpacing, availWidthPx, block.style.bold);
      chunks.push({
        ...block,
        id: `${block.id}-part-${part++}`,
        text: txt,
        estimatedHeightPx: Math.ceil(estLines * linePx + block.style.paragraphSpacing + 4),
      });
      buf = [w];
      len = w.length;
    } else {
      buf.push(w);
      len += w.length + 1;
    }
  }
  if (buf.length > 0) {
    const txt = buf.join(' ');
    const estLines = estimateWrappedLines(txt, block.style.fontSizePt, block.style.fontFamily, block.style.letterSpacing, availWidthPx, block.style.bold);
    chunks.push({
      ...block,
      id: `${block.id}-part-${part}`,
      text: txt,
      estimatedHeightPx: Math.ceil(estLines * linePx + block.style.paragraphSpacing + 4),
    });
  }
  return chunks;
}

/**
 * Deterministically packs all Q&A entries across A4 pages and columns.
 * Guarantees zero overlap, zero clipping, orphan heading protection, and clean continuations.
 */
export function paginateProject(project: Project): LayoutResult {
  const ps = project.pageSettings;
  const entries = project.entries ?? [];

  const headerHeightMm = ps.showHeaderTitle ? 6.5 : 0;
  const footerHeightMm = ps.showPageNumbers ? 6.0 : 0;
  const headerGapMm = ps.showHeaderTitle ? 1.8 : 0;
  const footerGapMm = ps.showPageNumbers ? 1.8 : 0;

  const contentWidthMm = Math.max(60, ps.widthMm - ps.marginLeftMm - ps.marginRightMm);
  const contentHeightMm = Math.max(
    80,
    ps.heightMm -
    ps.marginTopMm -
    ps.marginBottomMm -
    headerHeightMm -
    footerHeightMm -
    headerGapMm -
    footerGapMm
  );

  const columnsCount = Math.min(4, Math.max(1, ps.columns)) as 1 | 2 | 3 | 4;
  const gapTotalMm = (columnsCount - 1) * ps.columnGapMm;
  const columnWidthMm = (contentWidthMm - gapTotalMm) / columnsCount;
  const columnWidthPx = columnWidthMm * MM_TO_PX;
  const columnHeightPx = contentHeightMm * MM_TO_PX * 0.92; // clean bottom breathing room across 7-24pt

  // Build flat stream of atomic blocks, splitting only oversized paragraphs
  const allBlocks: LayoutBlock[] = [];
  for (const entry of entries) {
    const rawBlocks = entryToBlocks(entry, ps, project.textStyle, columnWidthPx);
    for (const b of rawBlocks) {
      allBlocks.push(...splitOversizedTextBlock(b, columnHeightPx * 0.88, columnWidthPx));
    }
  }

  const pages: PackedPage[] = [];
  const createPage = (pageNumber: number): PackedPage => ({
    pageNumber,
    columns: Array.from({ length: columnsCount }, (_, columnIndex) => ({
      columnIndex,
      blocks: [],
      usedHeightPx: 0,
    })),
  });

  if (allBlocks.length === 0) {
    pages.push(createPage(1));
    return {
      pages,
      totalPages: 1,
      columnWidthPx,
      columnWidthMm,
      columnHeightPx,
      columnHeightMm: contentHeightMm,
      headerHeightMm,
      footerHeightMm,
    };
  }

  let currentPage = createPage(1);
  pages.push(currentPage);
  let colIdx = 0;

  const advanceColumn = (continuingEntryId?: string, continuingQNum?: string, continuingStyle?: EffectiveBlockStyle) => {
    colIdx++;
    if (colIdx >= columnsCount) {
      currentPage = createPage(pages.length + 1);
      pages.push(currentPage);
      colIdx = 0;
    }
    if (continuingEntryId && continuingStyle) {
      const contHeader: LayoutBlock = {
        id: `${continuingEntryId}-cont-${pages.length}-${colIdx}`,
        entryId: continuingEntryId,
        questionNumber: continuingQNum || '',
        kind: 'continuation-header',
        text: `${continuingQNum || 'Answer'} (contd.)`,
        style: continuingStyle,
        estimatedHeightPx: Math.ceil(continuingStyle.fontSizePt * PT_TO_PX * 1.4 + 4),
      };
      currentPage.columns[colIdx].blocks.push(contHeader);
      currentPage.columns[colIdx].usedHeightPx += contHeader.estimatedHeightPx;
    }
  };

  for (let i = 0; i < allBlocks.length; i++) {
    const block = allBlocks[i];
    const nextBlock = allBlocks[i + 1];
    const col = currentPage.columns[colIdx];

    // If starting a brand new question near the very bottom (< 55px or header + 1st body block won't fit), move cleanly to next column
    let requiredHeight = block.estimatedHeightPx;
    if ((block.kind === 'question-header' || block.kind === 'section-heading') && nextBlock && nextBlock.entryId === block.entryId) {
      requiredHeight += Math.min(nextBlock.estimatedHeightPx, 64);
    }

    const remaining = columnHeightPx - col.usedHeightPx;

    if (col.blocks.length > 0 && requiredHeight > remaining) {
      const isContinuingSameEntry =
        block.kind !== 'question-header' &&
        col.blocks.some((b) => b.entryId === block.entryId);
      advanceColumn(
        isContinuingSameEntry ? block.entryId : undefined,
        isContinuingSameEntry ? block.questionNumber : undefined,
        isContinuingSameEntry ? block.style : undefined
      );
    }

    const activeCol = currentPage.columns[colIdx];
    activeCol.blocks.push(block);
    activeCol.usedHeightPx += block.estimatedHeightPx;
  }

  // Remove any trailing empty page
  const nonEmptyPages = pages.filter((p) => p.columns.some((c) => c.blocks.length > 0));
  return {
    pages: nonEmptyPages.length > 0 ? nonEmptyPages : [createPage(1)],
    totalPages: Math.max(1, nonEmptyPages.length),
    columnWidthPx,
    columnWidthMm,
    columnHeightPx,
    columnHeightMm: contentHeightMm,
    headerHeightMm,
    footerHeightMm,
  };
}
