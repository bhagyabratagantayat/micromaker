export type ColumnCount = 1 | 2 | 3 | 4 | 5 | 6;
export type TextAlignMode = 'left' | 'justify' | 'center';
export type FontFamilyId = 'times' | 'inter' | 'georgia' | 'mono' | 'arial';

export type LayoutMode = 'strict-single-page' | 'multi-page' | 'flow' | 'one-per-col-clip' | 'full-fill';

export interface PageSettings {
  paperSize: 'A4';
  widthMm: number; // 210
  heightMm: number; // 297
  orientation: 'portrait';
  columns: ColumnCount;
  layoutMode: LayoutMode;
  packShortQuestions: boolean;
  maxQuestionsPerColumn: 0 | 1 | 2 | 3 | 4;
  minFontSizePt: number;
  questionSpacingPx: number;
  answerSpacingPx: number;
  showHiddenQuestions: boolean;
  columnGapMm: number;
  showColumnDividers: boolean;
  dividerThicknessPx?: number;
  showGrid: boolean;
  snapToGrid: boolean;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  compactMode: boolean;
  removeLineSpace?: boolean;
  showPageNumbers: boolean;
  showHeaderTitle: boolean;
  accentColor: string;
  printMonochrome: boolean;
  printSheetMode?: 'portrait-a4' | 'two-up-landscape';
}

export interface TextStyleSettings {
  fontSize: number; // Default: 7 (range 3..24)
  headingSize: number; // Relative or pt
  fontFamily: FontFamilyId;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  textColor: string;
  highlightColor: string;
  lineHeight: number;
  letterSpacing: number; // em / px
  paragraphSpacing: number; // px
  textAlign: TextAlignMode;
  paddingPx: number;
  marginPx: number;
  offsetX: number; // relative position X (px)
  offsetY: number; // relative position Y (px)
}

export interface DiagramAttachment {
  id: string;
  type: 'image' | 'svg';
  url?: string; // /api/assets/<id>
  svgMarkup?: string;
  caption: string;
  widthPercent: number; // 30..100
  heightPx?: number;
  align: 'left' | 'center' | 'right';
  offsetX: number;
  offsetY: number;
  aspectRatio?: number;
}

export interface BlockStyleOverride {
  fontSize?: number;
  fontFamily?: FontFamilyId;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textColor?: string;
  highlightColor?: string;
  textAlign?: TextAlignMode;
  paddingPx?: number;
  marginPx?: number;
  offsetX?: number;
  offsetY?: number;
}

export type QAEntrySource = 'manual' | 'pdf_text' | 'ocr' | 'ai_generated' | 'ai_combined' | 'pasted';
export type AIStatus = 'none' | 'generated' | 'converted' | 'combined' | 'approved' | 'needs_review';

export interface QAEntry {
  id: string;
  projectId: string;
  positionOrder: number;
  moduleName: string;
  questionNumber: string;
  title: string;
  questionText: string;
  marks: number;
  answerRaw: string;
  answerFormatted: string;
  sourceType: QAEntrySource;
  aiStatus: AIStatus;
  ocrConfidence?: number | null;
  needsReview: boolean;
  reviewNote: string;
  styleOverrides: BlockStyleOverride;
  diagrams: DiagramAttachment[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  title: string;
  subject: string;
  templateId: string;
  pageSettings: PageSettings;
  textStyle: TextStyleSettings;
  createdAt: string;
  updatedAt: string;
  entries?: QAEntry[];
  entryCount?: number;
}

export interface ProjectVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  note: string;
  snapshotJson: string;
  createdAt: string;
}

export interface TemplateConfig {
  id: string;
  name: string;
  description: string;
  isBuiltin: boolean;
  pageSettings: Partial<PageSettings>;
  textStyle: Partial<TextStyleSettings>;
  previewBadge: string;
}

export interface ExportRecord {
  id: string;
  projectId: string;
  projectTitle?: string;
  format: 'pdf' | 'png' | 'zip';
  dpi: number;
  pageCount: number;
  filePath: string;
  fileName: string;
  fileSize: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AppSettings {
  defaultPaperSize: 'A4';
  defaultFontSize: number;
  defaultFontFamily: FontFamilyId;
  defaultColumns: ColumnCount;
  defaultMarginsMm: { top: number; right: number; bottom: number; left: number };
  defaultDpi: 150 | 300 | 600;
  pdfQuality: 'print' | 'standard';
  pngQuality: 'lossless' | 'standard';
  aiProvider: 'auto' | 'platform-groq' | 'gemini' | 'openai' | 'anthropic' | 'ollama' | 'firebase-ai';
  aiModel: string;
  aiApiKeyConfigured?: boolean;
  theme: 'blue-white' | 'high-contrast';
  studentName: string;
}
