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
      ? 0.44
      : family === 'georgia'
        ? 0.47
        : family === 'mono'
          ? 0.58
          : family === 'arial'
            ? 0.49
            : 0.49;
  return isUppercase ? base * 1.24 : base;
}

export function mergeEffectiveStyle(
  base: TextStyleSettings,
  override: BlockStyleOverride | undefined,
  printMonochrome: boolean,
  minFontSizePt = 7,
  answerSpacingPx?: number
): EffectiveBlockStyle {
  const minSz = Math.max(7, Math.min(24, minFontSizePt || 7));
  const fontSizePt = Math.min(24, Math.max(minSz, Number(override?.fontSize ?? base.fontSize ?? 9)));
  const headingDiff = (base.headingSize ?? fontSizePt + 0.5) - (base.fontSize ?? fontSizePt);
  const headingSizePt = Math.min(28, Math.max(minSz, fontSizePt + headingDiff));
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
    lineHeight: Math.max(1.08, Math.min(2.2, Number(base.lineHeight ?? 1.22))),
    letterSpacing: Number(base.letterSpacing ?? 0),
    paragraphSpacing: Math.max(0, Number(answerSpacingPx ?? base.paragraphSpacing ?? 2)),
    textAlign: override?.textAlign ?? base.textAlign ?? 'left',
    paddingPx: Math.max(0, Number(override?.paddingPx ?? base.paddingPx ?? 2)),
    marginPx: Math.max(0, Number(override?.marginPx ?? base.marginPx ?? 0)),
    offsetX: Number(override?.offsetX ?? base.offsetX ?? 0),
    offsetY: Number(override?.offsetY ?? base.offsetY ?? 0),
  };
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
  if (/^\d{1,2}\.\s+[A-Za-z0-9]/.test(t) && !/[.!?]$/.test(t)) return true;
  if (/^\*[A-Za-z0-9\s/&-]+:\*$/.test(t)) return true;
  return false;
}

export function entryToBlocks(
  entry: QAEntry,
  pageSettings: PageSettings,
  baseStyle: TextStyleSettings,
  colWidthPx: number
): LayoutBlock[] {
  const style = mergeEffectiveStyle(
    baseStyle,
    entry.styleOverrides,
    pageSettings.printMonochrome,
    pageSettings.minFontSizePt ?? 7,
    pageSettings.answerSpacingPx
  );
  const availWidthPx = Math.max(36, colWidthPx - style.paddingPx * 2 - style.marginPx * 2);
  const blocks: LayoutBlock[] = [];

  // 1. Question Header block
  let headerLines = 0;
  if (entry.moduleName) {
    headerLines += estimateWrappedLines(
      entry.moduleName.toUpperCase(),
      style.fontSizePt * 0.9,
      style.fontFamily,
      style.letterSpacing,
      availWidthPx,
      true,
      true
    );
  }
  if (entry.title) {
    const titleSz = style.fontSizePt >= 12 ? Math.max(8, style.fontSizePt * 0.9) : style.headingSizePt;
    headerLines += estimateWrappedLines(
      entry.title.toUpperCase(),
      titleSz,
      style.fontFamily,
      style.letterSpacing,
      availWidthPx,
      true,
      true
    );
  }
  const qLine = `${entry.questionNumber ? entry.questionNumber + '. ' : ''}${entry.questionText}`;
  headerLines += estimateWrappedLines(
    qLine,
    style.fontSizePt,
    style.fontFamily,
    style.letterSpacing,
    availWidthPx,
    true
  );
  headerLines += 1.6; // Marks + Answer: label + separator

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
          style.marginPx * 2 +
          4;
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
          style.marginPx * 2;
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
        const pPx =
          pLines * (style.fontSizePt * PT_TO_PX * style.lineHeight) +
          style.paragraphSpacing +
          style.marginPx * 2;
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
      text: '[Answer pending — click AI Answer or type answer]',
      style: { ...style, italic: true, textColor: pageSettings.printMonochrome ? '#404040' : '#64748B' },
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

interface QuestionUnit {
  entry: QAEntry;
  originalIndex: number;
  priorityTier: number; // 0: >=16m, 1: >=10m, 2: 8m, 3: <=6m
  allowSharing: boolean;
  blocks: LayoutBlock[];
  estimatedHeightPx: number;
}

function buildQuestionUnit(
  entry: QAEntry,
  originalIndex: number,
  ps: PageSettings,
  baseStyle: TextStyleSettings,
  colWidthPx: number,
  colHeightPx: number
): QuestionUnit {
  const blocks = entryToBlocks(entry, ps, baseStyle, colWidthPx);
  const spacing = Math.max(2, ps.questionSpacingPx ?? 6);
  const estimatedHeightPx = blocks.reduce((sum, b) => sum + b.estimatedHeightPx, 0) + spacing;
  const marks = Number(entry.marks ?? 8);

  let priorityTier = 3;
  if (marks >= 16) priorityTier = 0;
  else if (marks >= 10) priorityTier = 1;
  else if (marks >= 8) priorityTier = 2;

  // Dedicated rule: >=10m never shares a column; 8m shares only if <= 42% col height; <=6m shares if <= 58% col height
  const canPack = Boolean(ps.packShortQuestions ?? true) && (ps.maxQuestionsPerColumn ?? 2) >= 2;
  const allowSharing =
    canPack &&
    ((marks <= 6 && estimatedHeightPx <= colHeightPx * 0.58) ||
      (marks === 8 && estimatedHeightPx <= colHeightPx * 0.42));

  return {
    entry,
    originalIndex,
    priorityTier,
    allowSharing,
    blocks,
    estimatedHeightPx,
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
  const columnsCount = Math.min(4, Math.max(1, ps.columns)) as 1 | 2 | 3 | 4;
  const columnWidthMm = (contentWidthMm - (columnsCount - 1) * ps.columnGapMm) / columnsCount;
  const columnWidthPx = columnWidthMm * MM_TO_PX;
  const columnHeightPx = contentHeightMm * MM_TO_PX * 0.96;

  const entry = entryId ? (project.entries ?? []).find((e) => e.id === entryId) : undefined;
  const style = mergeEffectiveStyle(
    project.textStyle,
    entry?.styleOverrides,
    ps.printMonochrome,
    ps.minFontSizePt ?? 7,
    ps.answerSpacingPx
  );

  // Measure header height if entry is provided, otherwise reserve ~78px typical header
  let headerPx = 78;
  if (entry) {
    const hdrOnly = entryToBlocks({ ...entry, answerFormatted: '', answerRaw: '', diagrams: [] }, ps, project.textStyle, columnWidthPx);
    headerPx = hdrOnly[0]?.estimatedHeightPx ?? 78;
  }

  const availableAnswerHeightPx = Math.max(60, columnHeightPx - headerPx - (ps.questionSpacingPx ?? 6) - 10);
  const lineBoxPx = style.fontSizePt * PT_TO_PX * style.lineHeight + style.paddingPx * 0.5;
  const maxLines = Math.max(4, Math.floor(availableAnswerHeightPx / Math.max(8, lineBoxPx)));
  const availWidthPx = Math.max(36, columnWidthPx - style.paddingPx * 2 - style.marginPx * 2);
  const avgCharPx = style.fontSizePt * PT_TO_PX * getCharWidthFactor(style.fontFamily, false);
  const charsPerLine = Math.max(12, Math.floor((availWidthPx * 0.92) / Math.max(3, avgCharPx)));
  const charBudget = Math.floor(maxLines * charsPerLine * 0.86);
  const wordBudget = Math.max(25, Math.floor(charBudget / 6.2));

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
  const charsPerChunk = Math.max(40, Math.floor(((availWidthPx * 0.9) / Math.max(3, avgCharPx)) * maxLines));

  const chunks: LayoutBlock[] = [];
  let buf: string[] = [];
  let len = 0;
  let part = 0;
  for (const w of words) {
    if (len + w.length + 1 > charsPerChunk && buf.length > 0) {
      const txt = buf.join(' ');
      const estLines = estimateWrappedLines(
        txt,
        block.style.fontSizePt,
        block.style.fontFamily,
        block.style.letterSpacing,
        availWidthPx,
        block.style.bold
      );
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
    const estLines = estimateWrappedLines(
      txt,
      block.style.fontSizePt,
      block.style.fontFamily,
      block.style.letterSpacing,
      availWidthPx,
      block.style.bold
    );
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
 * Atomic 4-Column Question Distribution + Strict Single-Page / Multi-Page / Flow A4 Layout Engine.
 */
export function paginateProject(project: Project): LayoutResult {
  const ps = project.pageSettings;
  const entries = project.entries ?? [];
  const layoutMode: LayoutMode = ps.layoutMode || 'strict-single-page';

  const headerHeightMm = ps.showHeaderTitle ? 6.5 : 0;
  const footerHeightMm = ps.showPageNumbers ? 6.0 : 0;
  const headerGapMm = ps.showHeaderTitle ? 1.8 : 0;
  const footerGapMm = ps.showPageNumbers ? 1.8 : 0;

  const contentWidthMm = Math.max(60, ps.widthMm - ps.marginLeftMm - ps.marginRightMm);
  const contentHeightMm = Math.max(
    80,
    ps.heightMm - ps.marginTopMm - ps.marginBottomMm - headerHeightMm - footerHeightMm - headerGapMm - footerGapMm
  );

  const columnsCount = Math.min(4, Math.max(1, ps.columns)) as 1 | 2 | 3 | 4;
  const gapTotalMm = (columnsCount - 1) * ps.columnGapMm;
  const columnWidthMm = (contentWidthMm - gapTotalMm) / columnsCount;
  const columnWidthPx = columnWidthMm * MM_TO_PX;
  const columnHeightPx = contentHeightMm * MM_TO_PX * 0.96;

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

  // Legacy continuous flow mode (splits long answers cleanly with Q N (contd.) across pages/columns)
  if (layoutMode === 'flow') {
    return paginateContinuousFlow(
      project,
      columnsCount,
      columnWidthPx,
      columnWidthMm,
      columnHeightPx,
      contentHeightMm,
      headerHeightMm,
      footerHeightMm,
      createPage
    );
  }

  // Build atomic units and sort by priority tier while preserving user sequence inside each tier
  const units = entries.map((e, idx) =>
    buildQuestionUnit(e, idx, ps, project.textStyle, columnWidthPx, columnHeightPx)
  );
  const prioritized = [...units].sort((a, b) => {
    if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
    return a.originalIndex - b.originalIndex;
  });

  const maxPerCol = Math.min(2, Math.max(1, ps.maxQuestionsPerColumn ?? 2));
  const pages: PackedPage[] = [];
  const overflowWarnings: OverflowWarning[] = [];
  const displayedEntryIds: string[] = [];
  const queue = [...prioritized];

  const packOnePage = (pageNumber: number) => {
    const page = createPage(pageNumber);
    const colShareEligible: boolean[] = Array(columnsCount).fill(false);

    // Pass 1: Anchor up to `columnsCount` priority questions (Q1->Col1, Q2->Col2, Q3->Col3, Q4->Col4)
    for (let c = 0; c < columnsCount && queue.length > 0; c++) {
      const unit = queue.shift()!;
      const col = page.columns[c];
      const exceeds = unit.estimatedHeightPx > columnHeightPx;
      if (exceeds) {
        overflowWarnings.push({
          entryId: unit.entry.id,
          questionNumber: unit.entry.questionNumber,
          estimatedHeightPx: unit.estimatedHeightPx,
          columnHeightPx: Math.round(columnHeightPx),
        });
      }
      col.questionGroups.push({
        entryId: unit.entry.id,
        questionNumber: unit.entry.questionNumber,
        marks: unit.entry.marks,
        estimatedHeightPx: unit.estimatedHeightPx,
        exceedsColumnHeight: exceeds,
        blocks: unit.blocks,
      });
      col.blocks.push(...unit.blocks);
      col.usedHeightPx += unit.estimatedHeightPx;
      colShareEligible[c] = unit.allowSharing;
      displayedEntryIds.push(unit.entry.id);
    }

    // Pass 2: Pack at most ONE additional short question per eligible column if space permits
    if (ps.packShortQuestions && maxPerCol >= 2 && queue.length > 0) {
      for (let c = 0; c < columnsCount && queue.length > 0; c++) {
        if (!colShareEligible[c]) continue;
        const col = page.columns[c];
        if (col.questionGroups.length >= maxPerCol) continue;
        const remainingH = columnHeightPx - col.usedHeightPx;
        const candidateIdx = queue.findIndex(
          (u) => u.allowSharing && u.estimatedHeightPx <= remainingH
        );
        if (candidateIdx >= 0) {
          const [cand] = queue.splice(candidateIdx, 1);
          col.questionGroups.push({
            entryId: cand.entry.id,
            questionNumber: cand.entry.questionNumber,
            marks: cand.entry.marks,
            estimatedHeightPx: cand.estimatedHeightPx,
            exceedsColumnHeight: false,
            blocks: cand.blocks,
          });
          col.blocks.push(...cand.blocks);
          col.usedHeightPx += cand.estimatedHeightPx;
          displayedEntryIds.push(cand.entry.id);
        }
      }
    }

    return page;
  };

  if (layoutMode === 'strict-single-page' && !ps.showHiddenQuestions) {
    pages.push(packOnePage(1));
  } else {
    while (queue.length > 0) {
      pages.push(packOnePage(pages.length + 1));
    }
  }

  const hiddenEntries: HiddenEntrySummary[] = queue.map((u) => ({
    id: u.entry.id,
    questionNumber: u.entry.questionNumber,
    title: u.entry.title || u.entry.questionText.slice(0, 50),
    marks: u.entry.marks,
    reason:
      u.priorityTier <= 1
        ? `Exceeds 4-column single-page capacity (${u.entry.marks}-mark dedicated column rule)`
        : 'Exceeds 4-column single-page capacity',
  }));

  const displayedCount = displayedEntryIds.length;
  const hiddenCount = hiddenEntries.length;
  const capacitySummary =
    hiddenCount > 0
      ? `${displayedCount} questions displayed — ${hiddenCount} additional question${
          hiddenCount === 1 ? '' : 's'
        } hidden due to page capacity.`
      : `${displayedCount} question${displayedCount === 1 ? '' : 's'} displayed across ${pages.length} A4 page${
          pages.length === 1 ? '' : 's'
        }.`;

  return {
    pages,
    totalPages: pages.length,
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

function paginateContinuousFlow(
  project: Project,
  columnsCount: 1 | 2 | 3 | 4,
  columnWidthPx: number,
  columnWidthMm: number,
  columnHeightPx: number,
  contentHeightMm: number,
  headerHeightMm: number,
  footerHeightMm: number,
  createPage: (pageNumber: number) => PackedPage
): LayoutResult {
  const ps = project.pageSettings;
  const entries = project.entries ?? [];
  const allBlocks: LayoutBlock[] = [];
  for (const entry of entries) {
    const rawBlocks = entryToBlocks(entry, ps, project.textStyle, columnWidthPx);
    for (const b of rawBlocks) {
      allBlocks.push(...splitOversizedTextBlock(b, columnHeightPx * 0.88, columnWidthPx));
    }
  }

  const pages: PackedPage[] = [createPage(1)];
  let currentPage = pages[0];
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

    let requiredHeight = block.estimatedHeightPx;
    if (
      (block.kind === 'question-header' || block.kind === 'section-heading') &&
      nextBlock &&
      nextBlock.entryId === block.entryId
    ) {
      requiredHeight += Math.min(nextBlock.estimatedHeightPx, 64);
    }

    const remaining = columnHeightPx - col.usedHeightPx;
    if (col.blocks.length > 0 && requiredHeight > remaining) {
      const isContinuingSameEntry =
        block.kind !== 'question-header' && col.blocks.some((b) => b.entryId === block.entryId);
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

  const nonEmptyPages = pages.filter((p) => p.columns.some((c) => c.blocks.length > 0));
  const finalPages = nonEmptyPages.length > 0 ? nonEmptyPages : [createPage(1)];
  return {
    pages: finalPages,
    totalPages: finalPages.length,
    layoutMode: 'flow',
    columnWidthPx,
    columnWidthMm,
    columnHeightPx,
    columnHeightMm: contentHeightMm,
    headerHeightMm,
    footerHeightMm,
    displayedEntryIds: entries.map((e) => e.id),
    hiddenEntries: [],
    overflowWarnings: [],
    capacitySummary: `${entries.length} questions flowing across ${finalPages.length} pages.`,
  };
}
