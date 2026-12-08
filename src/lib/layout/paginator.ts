import {
  BlockStyleOverride,
  DiagramAttachment,
  FontFamilyId,
  LayoutMode,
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

export interface QuestionGroup {
  entryId: string;
  questionNumber: string;
  marks: number;
  estimatedHeightPx: number;
  exceedsColumnHeight: boolean;
  isContinuation?: boolean;
  blocks: LayoutBlock[];
}

export interface PackedColumn {
  columnIndex: number;
  blocks: LayoutBlock[];
  questionGroups: QuestionGroup[];
  usedHeightPx: number;
}

export interface PackedPage {
  pageNumber: number;
  columns: PackedColumn[];
}

export interface HiddenEntrySummary {
  id: string;
  questionNumber: string;
  title: string;
  marks: number;
  reason: string;
}

export interface OverflowWarning {
  entryId: string;
  questionNumber: string;
  estimatedHeightPx: number;
  columnHeightPx: number;
}

export interface LayoutResult {
  pages: PackedPage[];
  totalPages: number;
  layoutMode: LayoutMode;
  columnWidthPx: number;
  columnWidthMm: number;
  columnHeightPx: number;
  columnHeightMm: number;
  headerHeightMm: number;
  footerHeightMm: number;
  displayedEntryIds: string[];
  hiddenEntries: HiddenEntrySummary[];
  overflowWarnings: OverflowWarning[];
  capacitySummary: string;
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

export function getCharWidthFactor(family: FontFamilyId, isUppercase = false): number {
  const base =
    family === 'times'
      ? 0.412
      : family === 'georgia'
        ? 0.442
        : family === 'mono'
          ? 0.565
          : family === 'arial'
            ? 0.455
            : 0.455;
  return isUppercase ? base * 1.21 : base;
}

export function normalizeMicroText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\t+/g, ': ')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/(^|[\s(>])\*([^*\n]+?)\*(?=[\s.,;:?!)]|$)/gm, '$1$2')
    .replace(/(^|[\s(>])_([^_\n]+?)_(?=[\s.,;:?!)]|$)/gm, '$1$2');
}

export function mergeEffectiveStyle(
  base: TextStyleSettings,
  override: BlockStyleOverride | undefined,
  printMonochrome: boolean,
  minFontSizePt = 3,
  answerSpacingPx?: number,
  removeLineSpace = false
): EffectiveBlockStyle {
  const minSz = Math.max(3, Math.min(24, minFontSizePt || 3));
  const fontSizePt = Math.min(24, Math.max(minSz, Number(override?.fontSize ?? base.fontSize ?? 7)));
  const headingDiff = (base.headingSize ?? fontSizePt + 0.5) - (base.fontSize ?? fontSizePt);
  const headingSizePt = Math.min(28, Math.max(minSz, fontSizePt + headingDiff));
  const rawColor = override?.textColor ?? base.textColor ?? '#000000';
  const baseLineHeight = Math.max(0.85, Math.min(2.2, Number(base.lineHeight ?? 1.08)));
  return {
    fontSizePt,
    headingSizePt,
    fontFamily: override?.fontFamily ?? base.fontFamily ?? 'times',
    bold: override?.bold ?? base.bold ?? false,
    italic: override?.italic ?? base.italic ?? false,
    underline: override?.underline ?? base.underline ?? false,
    textColor: printMonochrome ? '#000000' : rawColor,
    highlightColor: printMonochrome ? 'transparent' : (override?.highlightColor ?? base.highlightColor ?? 'transparent'),
    lineHeight: removeLineSpace ? Math.max(0.85, Math.min(baseLineHeight, 0.96)) : baseLineHeight,
    letterSpacing: Number(base.letterSpacing ?? 0),
    paragraphSpacing: removeLineSpace ? 0 : Math.max(0, Number(answerSpacingPx ?? base.paragraphSpacing ?? 1)),
    textAlign: override?.textAlign ?? base.textAlign ?? 'left',
    paddingPx: removeLineSpace ? 0 : Math.max(0, Number(override?.paddingPx ?? base.paddingPx ?? 0)),
    marginPx: removeLineSpace ? 0 : Math.max(0, Number(override?.marginPx ?? base.marginPx ?? 0)),
    offsetX: Number(override?.offsetX ?? base.offsetX ?? 0),
    offsetY: Number(override?.offsetY ?? base.offsetY ?? 0),
  };
}

function computeCharsPerLine(
  fontSizePt: number,
  fontFamily: FontFamilyId,
  letterSpacingPx: number,
  availWidthPx: number,
  isBold = false,
  isUppercase = false
): number {
  const fontPx = fontSizePt * PT_TO_PX;
  const avgCharPx = Math.max(
    1.2,
    fontPx * getCharWidthFactor(fontFamily, isUppercase) * (isBold ? 1.04 : 1.0) +
      Math.max(-0.25, Math.min(3, letterSpacingPx))
  );
  const safeWidth = Math.max(20, availWidthPx * 0.975);
  return Math.max(6, Math.floor(safeWidth / avgCharPx));
}

export function estimateWrappedLines(
  text: string,
  fontSizePt: number,
  fontFamily: FontFamilyId,
  letterSpacingPx: number,
  availWidthPx: number,
  isBold = false,
  isUppercase = false
): number {
  if (!text.trim()) return 0;
  const charsPerLine = computeCharsPerLine(
    fontSizePt,
    fontFamily,
    letterSpacingPx,
    availWidthPx,
    isBold,
    isUppercase
  );

  let lines = 0;
  for (const para of text.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines += 0.4;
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
  if (/=\s*[A-Za-z][A-Za-z\s.]{5,}$/.test(t) && !/[0-9+/*×÷ρπ²³^()]/.test(t.slice(t.indexOf('=') + 1))) {
    return false;
  }
  if (/^[A-Za-z][A-Za-z0-9_()\s/]*=\s*[^=]/.test(t) && /[0-9+/*×÷ρπ²³^()]/.test(t.slice(t.indexOf('=') + 1))) {
    return true;
  }
  if (/^(KE|PE|Pmax|Betz Limit|Global Radiation|Hour Angle)\s*=/.test(t)) return true;
  return false;
}

function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (t.length > 78) return false;
  if (/^#{1,3}\s+/.test(t)) return true;
  if (/^\d{1,2}\.\s+[A-Za-z0-9]/.test(t) && !/[.!?]$/.test(t)) return true;
  if (/^\*[^*\n]{2,72}:\*$/.test(t)) return true;
  return false;
}

export function entryToBlocks(
  entry: QAEntry,
  pageSettings: PageSettings,
  baseStyle: TextStyleSettings,
  colWidthPx: number
): LayoutBlock[] {
  const noGap = Boolean(pageSettings.removeLineSpace);
  const style = mergeEffectiveStyle(
    baseStyle,
    entry.styleOverrides,
    pageSettings.printMonochrome,
    pageSettings.minFontSizePt ?? 3.5,
    pageSettings.answerSpacingPx,
    noGap
  );
  const availWidthPx = Math.max(30, colWidthPx - style.paddingPx * 2 - style.marginPx * 2);
  const lineBox = style.fontSizePt * PT_TO_PX * style.lineHeight;
  const blocks: LayoutBlock[] = [];

  // 1. Question Header block
  const cleanTitle = normalizeMicroText(entry.title || '');
  const cleanQuestionText = normalizeMicroText(entry.questionText || '');
  let headerPx = noGap ? 1.5 : style.paddingPx * 2 + style.paragraphSpacing + 3;
  if (entry.moduleName) {
    const modSize = Math.max(3, style.fontSizePt * 0.85);
    const modLines = estimateWrappedLines(
      normalizeMicroText(entry.moduleName).toUpperCase(),
      modSize,
      style.fontFamily,
      style.letterSpacing,
      availWidthPx,
      true,
      true
    );
    headerPx += modLines * (modSize * PT_TO_PX * (noGap ? 1.0 : 1.15)) + (noGap ? 0.5 : 1.5);
  }
  if (cleanTitle) {
    const titleSz = style.fontSizePt >= 12 ? Math.max(7, style.fontSizePt * 0.92) : style.headingSizePt;
    const tLines = estimateWrappedLines(
      cleanTitle.toUpperCase(),
      titleSz,
      style.fontFamily,
      style.letterSpacing,
      availWidthPx,
      true,
      true
    );
    headerPx += tLines * (titleSz * PT_TO_PX * (noGap ? 1.0 : 1.15)) + (noGap ? 0.5 : 2);
  }
  const qLine = cleanQuestionText
    ? `${entry.questionNumber ? entry.questionNumber + '. ' : ''}${cleanQuestionText}`
    : entry.questionNumber || '';
  const qLines = estimateWrappedLines(
    qLine,
    style.fontSizePt,
    style.fontFamily,
    style.letterSpacing,
    availWidthPx,
    false
  );
  headerPx += qLines * lineBox;
  const metaSize = Math.max(3, style.fontSizePt * 0.92);
  headerPx += noGap ? metaSize * PT_TO_PX * 1.02 + 1.5 : metaSize * PT_TO_PX * 1.15 * 2 + 4;

  blocks.push({
    id: `${entry.id}-hdr`,
    entryId: entry.id,
    questionNumber: entry.questionNumber,
    kind: 'question-header',
    text: qLine,
    moduleName: entry.moduleName ? normalizeMicroText(entry.moduleName) : '',
    title: cleanTitle,
    marks: entry.marks,
    style,
    estimatedHeightPx: Math.ceil(headerPx),
  });

  // 2. Answer body blocks
  const ansText = (entry.answerFormatted || entry.answerRaw || '').trim();
  if (ansText) {
    const rawLines = ansText.split('\n');
    for (let idx = 0; idx < rawLines.length; idx++) {
      const rawLine = rawLines[idx].trim();
      if (!rawLine) continue;

      if (isHeadingLine(rawLine)) {
        const cleanHeading = normalizeMicroText(rawLine.replace(/^#{1,3}\s+/, ''));
        const hLines = estimateWrappedLines(
          cleanHeading,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx,
          true
        );
        const hPx = noGap
          ? hLines * lineBox
          : hLines * lineBox + Math.max(0.5, style.paragraphSpacing) + style.marginPx * 2 + style.paddingPx * 2 + 1;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'section-heading',
          text: cleanHeading,
          style,
          estimatedHeightPx: Math.round(hPx * 10) / 10,
        });
      } else if (isFormulaLine(rawLine)) {
        const cleanFormula = normalizeMicroText(rawLine);
        const fLines = estimateWrappedLines(
          cleanFormula,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx - (noGap || pageSettings.compactMode ? 0 : 8),
          true
        );
        const fPx = noGap
          ? fLines * lineBox
          : fLines * lineBox + style.paragraphSpacing + style.paddingPx * 2 + style.marginPx * 2 + (pageSettings.compactMode ? 2 : 4);
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'formula',
          text: cleanFormula,
          style,
          estimatedHeightPx: Math.ceil(fPx),
        });
      } else if (/^([a-z]\)|[-•*]|\d+\)|\d+\.\s+(?:\*\*|\*)?[A-Za-z][^:\n]{1,42}:)/i.test(rawLine)) {
        const cleanItem = normalizeMicroText(rawLine);
        const iLines = estimateWrappedLines(
          cleanItem,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx - (noGap ? 0 : 2),
          style.bold
        );
        const iPx = noGap
          ? iLines * lineBox
          : iLines * lineBox + Math.max(0.2, style.paragraphSpacing * 0.3) + style.paddingPx * 2 + style.marginPx * 2;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'list-item',
          text: cleanItem,
          style,
          estimatedHeightPx: Math.round(iPx * 10) / 10,
        });
      } else {
        const cleanPara = normalizeMicroText(rawLine);
        const pLines = estimateWrappedLines(
          cleanPara,
          style.fontSizePt,
          style.fontFamily,
          style.letterSpacing,
          availWidthPx,
          style.bold
        );
        const pPx = noGap
          ? pLines * lineBox
          : pLines * lineBox + style.paragraphSpacing + style.paddingPx * 2 + style.marginPx * 2;
        blocks.push({
          id: `${entry.id}-b-${idx}`,
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          kind: 'paragraph',
          text: cleanPara,
          style,
          estimatedHeightPx: Math.round(pPx * 10) / 10,
        });
      }
    }
  } else {
    blocks.push({
      id: `${entry.id}-empty`,
      entryId: entry.id,
      questionNumber: entry.questionNumber,
      kind: 'paragraph',
      text: '[Answer pending — click AI Answer or type answer]',
      style: { ...style, italic: true, textColor: pageSettings.printMonochrome ? '#404040' : '#525252' },
      estimatedHeightPx: Math.ceil(lineBox * 2 + 4),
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
      estimatedHeightPx: Math.ceil(imgH + capH + 8),
    });
  }

  return blocks;
}

/**
 * Splits an oversized or column-straddling paragraph / list-item block cleanly along word boundaries
 * so text never clips at column bottoms and continues neatly into the next column.
 */
function splitBlockForHeight(
  block: LayoutBlock,
  maxHeightPx: number,
  colWidthPx: number
): { fit: LayoutBlock | null; rest: LayoutBlock | null } {
  if (block.estimatedHeightPx <= maxHeightPx) {
    return { fit: block, rest: null };
  }
  if (
    block.kind === 'question-header' ||
    block.kind === 'continuation-header' ||
    block.kind === 'section-heading' ||
    block.kind === 'diagram'
  ) {
    return { fit: null, rest: block };
  }

  const s = block.style;
  const availWidthPx = Math.max(
    24,
    colWidthPx - s.paddingPx * 2 - s.marginPx * 2 - (block.kind === 'list-item' && s.paragraphSpacing > 0 ? 2 : 0)
  );
  const lineBox = s.fontSizePt * PT_TO_PX * s.lineHeight;
  const gapPx = s.paragraphSpacing === 0
    ? 0
    : block.kind === 'list-item'
      ? Math.max(0.25, s.paragraphSpacing * 0.3)
      : s.paragraphSpacing;
  const chromePx = gapPx + s.paddingPx * 2 + s.marginPx * 2;
  const maxLines = Math.floor((maxHeightPx - chromePx) / lineBox);
  if (maxLines < 1) {
    return { fit: null, rest: block };
  }

  const words = block.text.split(/\s+/).filter(Boolean);
  if (words.length < 3) {
    return { fit: null, rest: block };
  }

  const charsPerLine = computeCharsPerLine(
    s.fontSizePt,
    s.fontFamily,
    s.letterSpacing,
    availWidthPx,
    s.bold
  );

  let linesUsed = 1;
  let lineLen = 0;
  let splitIdx = 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.length > charsPerLine) {
      if (lineLen > 0) {
        linesUsed++;
        lineLen = 0;
      }
      linesUsed += Math.ceil(w.length / charsPerLine) - 1;
      lineLen = w.length % charsPerLine;
    } else if (lineLen === 0) {
      lineLen = w.length;
    } else if (lineLen + 1 + w.length <= charsPerLine) {
      lineLen += 1 + w.length;
    } else {
      linesUsed++;
      lineLen = w.length;
    }

    if (linesUsed > maxLines) {
      splitIdx = i;
      break;
    }
    splitIdx = i + 1;
  }

  if (splitIdx < 1 || splitIdx >= words.length - 1) {
    if (splitIdx < 1) return { fit: null, rest: block };
    return { fit: block, rest: null };
  }

  const headText = words.slice(0, splitIdx).join(' ');
  const tailText = words.slice(splitIdx).join(' ');
  const headLines = estimateWrappedLines(
    headText,
    s.fontSizePt,
    s.fontFamily,
    s.letterSpacing,
    availWidthPx,
    s.bold
  );
  const tailLines = estimateWrappedLines(
    tailText,
    s.fontSizePt,
    s.fontFamily,
    s.letterSpacing,
    availWidthPx,
    s.bold
  );

  return {
    fit: {
      ...block,
      id: `${block.id}-p1`,
      text: headText,
      estimatedHeightPx: Math.ceil(headLines * lineBox + chromePx),
    },
    rest: {
      ...block,
      id: `${block.id}-p2`,
      text: tailText,
      estimatedHeightPx: Math.ceil(tailLines * lineBox + chromePx),
    },
  };
}

/**
 * Estimates character/word/line budget inside a target column for the Space-Aware AI Engine.
 */
export function computeColumnSpaceBudget(project: Project, entryId?: string): {
  columnWidthPx: number;
  columnHeightPx: number;
  availableAnswerHeightPx: number;
  charsPerLine: number;
  maxLines: number;
  wordBudget: number;
  charBudget: number;
} {
  const ps = project.pageSettings;
  const headerH = ps.showHeaderTitle ? 8.3 : 0;
  const footerH = ps.showPageNumbers ? 7.8 : 0;
  const contentWidthMm = Math.max(60, ps.widthMm - ps.marginLeftMm - ps.marginRightMm);
  const contentHeightMm = Math.max(80, ps.heightMm - ps.marginTopMm - ps.marginBottomMm - headerH - footerH);
  const columnsCount = Math.min(6, Math.max(1, ps.columns));
  const columnWidthMm = (contentWidthMm - (columnsCount - 1) * ps.columnGapMm) / columnsCount;
  const columnWidthPx = columnWidthMm * MM_TO_PX;
  const columnHeightPx = contentHeightMm * MM_TO_PX * (ps.removeLineSpace ? 0.97 : 0.94);

  const entry = entryId ? (project.entries ?? []).find((e) => e.id === entryId) : undefined;
  const style = mergeEffectiveStyle(
    project.textStyle,
    entry?.styleOverrides,
    ps.printMonochrome,
    ps.minFontSizePt ?? 3,
    ps.answerSpacingPx,
    Boolean(ps.removeLineSpace)
  );

  let headerPx = 56;
  if (entry) {
    const hdrOnly = entryToBlocks(
      { ...entry, answerFormatted: '', answerRaw: '', diagrams: [] },
      ps,
      project.textStyle,
      columnWidthPx
    );
    headerPx = hdrOnly[0]?.estimatedHeightPx ?? 56;
  }

  const availableAnswerHeightPx = Math.max(60, columnHeightPx - headerPx - (ps.questionSpacingPx ?? 4) - 6);
  const lineBoxPx = style.fontSizePt * PT_TO_PX * style.lineHeight;
  const maxLines = Math.max(4, Math.floor(availableAnswerHeightPx / Math.max(6, lineBoxPx)));
  const availWidthPx = Math.max(30, columnWidthPx - style.paddingPx * 2 - style.marginPx * 2);
  const charsPerLine = computeCharsPerLine(
    style.fontSizePt,
    style.fontFamily,
    style.letterSpacing,
    availWidthPx,
    false
  );
  const charBudget = Math.floor(maxLines * charsPerLine * 0.88);
  const wordBudget = Math.max(25, Math.floor(charBudget / 6.0));

  return {
    columnWidthPx,
    columnHeightPx,
    availableAnswerHeightPx,
    charsPerLine,
    maxLines,
    wordBudget,
    charBudget,
  };
}

/**
 * Intelligent 1–6 Column Sequential Block-Level + Controlled-Continuation A4 Paginator.
 *
 * Behavior:
 * 1. Fills Column 1 -> Column 2 -> Column 3 -> Column 4 (-> Page 2+) cleanly in sequence.
 * 2. Keeps each Q&A intact inside the same column whenever it fits (`unitHeight <= colRemaining`).
 * 3. If a Q&A doesn't fit in the remaining column height AND fits within a fresh full column (`<= columnHeightPx`),
 *    moves the ENTIRE Q&A block cleanly to the next column (or next A4 page).
 * 4. If a Q&A legitimately exceeds 1 full column height (long exam answer), allows controlled
 *    continuation across subsequent columns/pages with a clean `Q N (contd.)` continuation header.
 */
export function paginateProject(project: Project): LayoutResult {
  const ps = project.pageSettings;
  const entries = project.entries ?? [];
  const layoutMode: LayoutMode = ps.layoutMode || 'multi-page';

  const headerHeightMm = ps.showHeaderTitle ? 6.0 : 0;
  const footerHeightMm = ps.showPageNumbers ? 5.5 : 0;
  const headerGapMm = ps.showHeaderTitle ? 1.5 : 0;
  const footerGapMm = ps.showPageNumbers ? 1.5 : 0;

  const contentWidthMm = Math.max(60, ps.widthMm - ps.marginLeftMm - ps.marginRightMm);
  const contentHeightMm = Math.max(
    80,
    ps.heightMm - ps.marginTopMm - ps.marginBottomMm - headerHeightMm - footerHeightMm - headerGapMm - footerGapMm
  );

  const columnsCount = Math.min(6, Math.max(1, Number(ps.columns) || 4));
  const gapTotalMm = (columnsCount - 1) * ps.columnGapMm;
  const columnWidthMm = (contentWidthMm - gapTotalMm) / columnsCount;
  const columnWidthPx = columnWidthMm * MM_TO_PX;
  const columnHeightPx = contentHeightMm * MM_TO_PX * (ps.removeLineSpace ? 0.97 : 0.94);

  const createPage = (pageNumber: number): PackedPage => ({
    pageNumber,
    columns: Array.from({ length: columnsCount }, (_, columnIndex) => ({
      columnIndex,
      blocks: [],
      questionGroups: [],
      usedHeightPx: 0,
    })),
  });

  if (entries.length === 0) {
    return {
      pages: [createPage(1)],
      totalPages: 1,
      layoutMode,
      columnWidthPx,
      columnWidthMm,
      columnHeightPx,
      columnHeightMm: contentHeightMm,
      headerHeightMm,
      footerHeightMm,
      displayedEntryIds: [],
      hiddenEntries: [],
      overflowWarnings: [],
      capacitySummary: '0 questions in project.',
    };
  }

  const isOnePerColClip = layoutMode === 'one-per-col-clip';
  const isFullFill = layoutMode === 'full-fill';
  const maxPerColRaw = Number(ps.maxQuestionsPerColumn ?? 0);
  const maxPerCol = isOnePerColClip ? 1 : maxPerColRaw > 0 ? Math.min(4, maxPerColRaw) : 999;
  const questionGapPx = ps.removeLineSpace ? 1 : Math.max(2, Number(ps.questionSpacingPx ?? 4));
  const strictSinglePage = layoutMode === 'strict-single-page' && !ps.showHiddenQuestions;

  const pages: PackedPage[] = [createPage(1)];
  let pageIdx = 0;
  let colIdx = 0;
  const displayedEntrySet = new Set<string>();
  const hiddenEntries: HiddenEntrySummary[] = [];
  const overflowWarnings: OverflowWarning[] = [];

  const getCurrentCol = () => pages[pageIdx].columns[colIdx];

  const advanceColumn = (): boolean => {
    if (colIdx + 1 < columnsCount) {
      colIdx++;
      return true;
    }
    if (strictSinglePage) {
      return false;
    }
    pages.push(createPage(pages.length + 1));
    pageIdx++;
    colIdx = 0;
    return true;
  };

  const addGroupToCurrentCol = (
    entry: QAEntry,
    blocks: LayoutBlock[],
    heightPx: number,
    isContinuation: boolean,
    exceedsColumnHeight = false
  ) => {
    const col = getCurrentCol();
    const gap = col.questionGroups.length > 0 ? questionGapPx : 0;
    col.questionGroups.push({
      entryId: entry.id,
      questionNumber: entry.questionNumber,
      marks: entry.marks,
      estimatedHeightPx: heightPx,
      exceedsColumnHeight,
      isContinuation,
      blocks,
    });
    col.blocks.push(...blocks);
    col.usedHeightPx += gap + heightPx;
    displayedEntrySet.add(entry.id);
  };

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const blocks = entryToBlocks(entry, ps, project.textStyle, columnWidthPx);
    const totalHeightPx = blocks.reduce((acc, b) => acc + b.estimatedHeightPx, 0);

    // Respect optional explicit maxQuestionsPerColumn if user selected 1/2/3/4
    if (getCurrentCol().questionGroups.length >= maxPerCol) {
      if (!advanceColumn()) {
        for (let k = i; k < entries.length; k++) {
          hiddenEntries.push({
            id: entries[k].id,
            questionNumber: entries[k].questionNumber,
            title: entries[k].title || entries[k].questionText.slice(0, 50),
            marks: entries[k].marks,
            reason: 'Exceeds single-page column limit',
          });
        }
        break;
      }
    }

    const col = getCurrentCol();
    const gapNeeded = col.questionGroups.length > 0 ? questionGapPx : 0;
    const remaining = columnHeightPx - col.usedHeightPx - gapNeeded;

    // 1. Atomic fit inside current column (or pure atomic keep-together when moving to fresh column)
    if (totalHeightPx <= remaining) {
      addGroupToCurrentCol(entry, blocks, totalHeightPx, false, false);
      continue;
    }

    if (totalHeightPx <= columnHeightPx && layoutMode !== 'flow' && !isFullFill && !isOnePerColClip) {
      // Whole Q&A fits in one column -> move intact to next column / page
      if (!advanceColumn()) {
        for (let k = i; k < entries.length; k++) {
          hiddenEntries.push({
            id: entries[k].id,
            questionNumber: entries[k].questionNumber,
            title: entries[k].title || entries[k].questionText.slice(0, 50),
            marks: entries[k].marks,
            reason: 'Exceeds single-page A4 capacity',
          });
        }
        break;
      }
      addGroupToCurrentCol(entry, blocks, totalHeightPx, false, false);
      continue;
    }

    // Special Mode: Strictly 1 Question per Column — fit as many full word-wrapped lines as columnHeightPx allows, clip overflow cleanly without spilling into next column
    if (isOnePerColClip) {
      const colBlocks: LayoutBlock[] = [];
      let usedH = 0;
      let clipped = false;
      for (const b of blocks) {
        const spaceLeft = columnHeightPx - usedH;
        if (spaceLeft <= 6) {
          clipped = true;
          break;
        }
        if (b.estimatedHeightPx <= spaceLeft) {
          colBlocks.push(b);
          usedH += b.estimatedHeightPx;
        } else {
          const { fit } = splitBlockForHeight(b, spaceLeft, columnWidthPx);
          if (fit) {
            colBlocks.push(fit);
            usedH += fit.estimatedHeightPx;
          }
          clipped = true;
          break;
        }
      }
      if (colBlocks.length === 0 && blocks.length > 0) {
        colBlocks.push(blocks[0]);
        usedH = Math.min(columnHeightPx, blocks[0].estimatedHeightPx);
        clipped = true;
      }
      addGroupToCurrentCol(entry, colBlocks, usedH, false, clipped);
      if (clipped) {
        overflowWarnings.push({
          entryId: entry.id,
          questionNumber: entry.questionNumber,
          estimatedHeightPx: totalHeightPx,
          columnHeightPx: Math.round(columnHeightPx),
        });
      }
      continue;
    }

    // 2. Oversized Q&A (taller than 1 column) OR Continuous Flow / Full-Fill mode:
    // In standard modes move to next column if < 25% left; in Full-Fill use every line down to the bottom margin
    const hdrPlusFirst = (blocks[0]?.estimatedHeightPx ?? 40) + Math.min(blocks[1]?.estimatedHeightPx ?? 24, 36);
    const shouldSkipPartialCol = isFullFill
      ? col.blocks.length > 0 && remaining < hdrPlusFirst
      : col.blocks.length > 0 && (remaining < columnHeightPx * 0.25 || remaining < hdrPlusFirst);
    if (shouldSkipPartialCol) {
      if (!advanceColumn()) {
        for (let k = i; k < entries.length; k++) {
          hiddenEntries.push({
            id: entries[k].id,
            questionNumber: entries[k].questionNumber,
            title: entries[k].title || entries[k].questionText.slice(0, 50),
            marks: entries[k].marks,
            reason: 'Exceeds single-page A4 capacity',
          });
        }
        break;
      }
    }

    // Stream blocks across columns/pages with controlled continuation & orphan protection
    const blockQueue = [...blocks];
    let currentSliceBlocks: LayoutBlock[] = [];
    let currentSliceHeight = 0;
    let isContinuationSlice = false;
    let stoppedSinglePage = false;

    const flushSlice = () => {
      if (currentSliceBlocks.length === 0) return;
      addGroupToCurrentCol(entry, currentSliceBlocks, currentSliceHeight, isContinuationSlice, false);
      currentSliceBlocks = [];
      currentSliceHeight = 0;
    };

    const moveToNextColWithContinuation = (): boolean => {
      flushSlice();
      if (!advanceColumn()) {
        stoppedSinglePage = true;
        return false;
      }
      isContinuationSlice = true;
      const firstStyle = blocks[0]?.style ?? mergeEffectiveStyle(project.textStyle, entry.styleOverrides, ps.printMonochrome, 3, ps.answerSpacingPx, Boolean(ps.removeLineSpace));
      const qLabel = entry.questionNumber || `Q${i + 1}`;
      const contHeader: LayoutBlock = {
        id: `${entry.id}-cont-${pages.length}-${colIdx}-${Math.random().toString(36).slice(2, 6)}`,
        entryId: entry.id,
        questionNumber: entry.questionNumber,
        kind: 'continuation-header',
        text: `${qLabel} (contd.)`,
        style: firstStyle,
        estimatedHeightPx: Math.ceil(firstStyle.fontSizePt * PT_TO_PX * 1.25 + 3),
      };
      currentSliceBlocks.push(contHeader);
      currentSliceHeight += contHeader.estimatedHeightPx;
      return true;
    };

    while (blockQueue.length > 0) {
      const b = blockQueue.shift()!;
      const activeCol = getCurrentCol();
      const baseUsed = activeCol.usedHeightPx + (activeCol.questionGroups.length > 0 && currentSliceBlocks.length === 0 ? questionGapPx : 0);
      const colRemaining = columnHeightPx - baseUsed - currentSliceHeight;

      // Prevent orphaned headings only in standard modes; Full-Fill packs right down to bottom line
      const nextB = blockQueue[0];
      let neededWithOrphanGuard = b.estimatedHeightPx;
      if (
        !isFullFill &&
        (b.kind === 'question-header' || b.kind === 'section-heading') &&
        nextB &&
        nextB.entryId === b.entryId
      ) {
        neededWithOrphanGuard += Math.min(nextB.estimatedHeightPx, 24);
      }

      if (neededWithOrphanGuard <= colRemaining) {
        currentSliceBlocks.push(b);
        currentSliceHeight += b.estimatedHeightPx;
        continue;
      }

      // Try clean word-level split if block won't fit completely in remaining space
      const { fit, rest } = splitBlockForHeight(b, colRemaining, columnWidthPx);
      if (fit) {
        currentSliceBlocks.push(fit);
        currentSliceHeight += fit.estimatedHeightPx;
        if (rest) {
          blockQueue.unshift(rest);
          if (!moveToNextColWithContinuation()) break;
        }
        continue;
      }

      // Doesn't fit here and couldn't split: advance column unless we are already at the top of a fresh empty column
      if (activeCol.blocks.length === 0 && currentSliceBlocks.length === 0) {
        // Guaranteed safety guard if single non-splittable diagram > columnHeightPx
        const { fit: maxFit, rest: maxRest } = splitBlockForHeight(b, columnHeightPx * 0.92, columnWidthPx);
        if (maxFit && maxRest) {
          currentSliceBlocks.push(maxFit);
          currentSliceHeight += maxFit.estimatedHeightPx;
          blockQueue.unshift(maxRest);
          if (!moveToNextColWithContinuation()) break;
        } else {
          currentSliceBlocks.push(b);
          currentSliceHeight += b.estimatedHeightPx;
          if (b.estimatedHeightPx > columnHeightPx) {
            overflowWarnings.push({
              entryId: entry.id,
              questionNumber: entry.questionNumber,
              estimatedHeightPx: b.estimatedHeightPx,
              columnHeightPx: Math.round(columnHeightPx),
            });
          }
        }
      } else {
        blockQueue.unshift(b);
        if (!moveToNextColWithContinuation()) break;
      }
    }

    flushSlice();

    if (stoppedSinglePage) {
      overflowWarnings.push({
        entryId: entry.id,
        questionNumber: entry.questionNumber,
        estimatedHeightPx: totalHeightPx,
        columnHeightPx: Math.round(columnHeightPx),
      });
      for (let k = i + 1; k < entries.length; k++) {
        hiddenEntries.push({
          id: entries[k].id,
          questionNumber: entries[k].questionNumber,
          title: entries[k].title || entries[k].questionText.slice(0, 50),
          marks: entries[k].marks,
          reason: 'Remaining answer exceeds single-page A4 capacity',
        });
      }
      break;
    }
  }

  const nonEmptyPages = pages.filter((p) => p.columns.some((c) => c.blocks.length > 0));
  const finalPages = nonEmptyPages.length > 0 ? nonEmptyPages : [createPage(1)];
  finalPages.forEach((p, idx) => {
    p.pageNumber = idx + 1;
  });

  const displayedEntryIds = Array.from(displayedEntrySet);
  const displayedCount = displayedEntryIds.length;
  const hiddenCount = hiddenEntries.length;
  const capacitySummary =
    hiddenCount > 0
      ? `${displayedCount} question(s) displayed — ${hiddenCount} additional question${hiddenCount === 1 ? '' : 's'} hidden due to 1-page limit.`
      : `${displayedCount} question${displayedCount === 1 ? '' : 's'} displayed cleanly across ${finalPages.length} A4 page${finalPages.length === 1 ? '' : 's'}.`;

  return {
    pages: finalPages,
    totalPages: finalPages.length,
    layoutMode,
    columnWidthPx,
    columnWidthMm,
    columnHeightPx,
    columnHeightMm: contentHeightMm,
    headerHeightMm,
    footerHeightMm,
    displayedEntryIds,
    hiddenEntries,
    overflowWarnings,
    capacitySummary,
  };
}
