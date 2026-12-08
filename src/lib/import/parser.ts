import { QAEntry, QAEntrySource } from '@/types/micro-notes';
import { v4 as uuidv4 } from 'uuid';

export interface ParsedQAItem {
  questionNumber: string;
  title: string;
  moduleName: string;
  questionText: string;
  marks: number;
  answerRaw: string;
  answerFormatted: string;
  sourceType: QAEntrySource;
  ocrConfidence: number | null;
  needsReview: boolean;
  reviewNote: string;
}

export interface PdfExtractResult {
  fileName: string;
  pageCount: number;
  ocrPages: number;
  pages: Array<{
    pageNumber: number;
    mode: 'text' | 'ocr';
    text: string;
    columns?: string[];
    confidence: number;
    columnsDetected: number;
  }>;
}

/**
 * Normalizes and formats raw answer text into clean Micro Notes blocks
 * without altering technical terminology, formulas, or definitions.
 */
export function formatRawAnswerForNotes(raw: string): string {
  if (!raw || !raw.trim()) return '';
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim());

  const isStructuralStart = (line: string) =>
    /^(\d{1,2}\.\s+[A-Za-z0-9]|#{1,3}\s+|[a-z]\)\s+|[-•*]\s+|\*[A-Za-z]|Answer\s*:|Diagram\s*:|Commands?\s*:|Examples?\s*:|Where[,:]|Fig\b)/i.test(
      line
    );

  const isAllCapsHeading = (line: string) =>
    line.length >= 4 && line.length <= 65 && /^[A-Z0-9\s.,/&()-]+$/.test(line) && /[A-Z]{3}/.test(line);

  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    if (!line) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    // Fix common OCR comma instead of period on numbered section headings like "1, INTRODUCTION"
    line = line.replace(/^(\d{1,2})\s*,\s+([A-Z])/, '$1. $2');

    if (out.length === 0) {
      out.push(line);
      continue;
    }

    const prev = out[out.length - 1];
    const prevIsSectionHeading = /^(\d{1,2}\.\s+[A-Za-z]|#{1,3}\s+|Answer\s*:)/i.test(prev);
    const lineLooksLikeSentence = line.length > 45 || /[.!?]$/.test(line);
    if (
      prev === '' ||
      isStructuralStart(line) ||
      isAllCapsHeading(line) ||
      isAllCapsHeading(prev) ||
      (prevIsSectionHeading && lineLooksLikeSentence)
    ) {
      out.push(line);
    } else if (/^[A-Za-z0-9(]/.test(line) && !/[.!?]$/.test(prev) && prev.length < 75) {
      // Reflow soft-wrapped OCR/PDF line into its parent paragraph/bullet
      if (prev.endsWith('-')) {
        out[out.length - 1] = prev.slice(0, -1) + line;
      } else {
        out[out.length - 1] = `${prev} ${line}`;
      }
    } else {
      out.push(line);
    }
  }
  return out.join('\n').trim();
}

/**
 * Extracts structured Q&A items from vector PDF text or column-aware OCR output.
 */
export function parseExtractedDocument(
  extract: PdfExtractResult
): { subject: string; items: ParsedQAItem[]; warnings: string[] } {
  const warnings: string[] = [];
  let detectedSubject = '';

  // Check if pages contain multi-column OCR chunks (like CAD 7 SEM.pdf)
  const hasColumnChunks = extract.pages.some(
    (p) => p.mode === 'ocr' && ((p.columns && p.columns.length > 1) || p.text.includes('<<<COLUMN_BREAK>>>'))
  );

  if (hasColumnChunks) {
    const items: ParsedQAItem[] = [];
    for (const page of extract.pages) {
      const colTexts =
        page.columns && page.columns.length > 0
          ? page.columns
          : page.text.split('<<<COLUMN_BREAK>>>').map((s) => s.trim());

      for (let colIdx = 0; colIdx < colTexts.length; colIdx++) {
        const colText = colTexts[colIdx].trim();
        if (!colText) continue;
        const parsedCol = parseSingleColumnQA(
          colText,
          items.length + 1,
          page.confidence,
          page.pageNumber,
          colIdx + 1
        );
        items.push(...parsedCol);
      }
      if (page.confidence < 78) {
        warnings.push(`Page ${page.pageNumber} had OCR confidence ${page.confidence}% — flagged for review.`);
      }
    }
    return { subject: detectedSubject, items, warnings };
  }

  // Combine pages linearly for standard single-column / question-bank PDFs (like PCAC4002_48_Questions_Simple.pdf)
  const allLines: Array<{ line: string; pageNumber: number; confidence: number }> = [];
  for (const page of extract.pages) {
    for (const rawLine of page.text.replace(/\r\n/g, '\n').split('\n')) {
      const cleaned = rawLine.replace(/\u0000/g, '').trim();
      if (cleaned) {
        allLines.push({ line: cleaned, pageNumber: page.pageNumber, confidence: page.confidence });
      }
    }
  }

  const items: ParsedQAItem[] = [];
  let currentMarks = 8;
  let currentModule = '';
  let activeItem: ParsedQAItem | null = null;
  let readingAnswer = false;

  const marksHeaderRe = /^(?:part\s+[a-z]\s*[-–:]?\s*)?(\d{1,2})\s*marks?\s*(?:questions?|section)?\b/i;
  const moduleHeaderRe = /^(?:module|unit)\s+[ivx0-9]+\b.*/i;
  const explicitQuestionRe = /^(?:Q\.?\s*(\d{1,3})\s*[.:)\-]?|Question\s+(\d{1,3})\s*[.:)\-]?)\s*(.+)$/i;
  const numericQuestionRe = /^(\d{1,3})\.\s+(.+)$/i;
  const answerMarkerRe = /^answers?\s*[:\-]?\s*(.*)$/i;

  // If document uses explicit Q1./Q2./Question 1 markers, never treat numbered answer sections (e.g. "1. INTRODUCTION...") as new questions.
  const hasExplicitQMarkers = allLines.some(({ line }) => explicitQuestionRe.test(line));
  const sectionWordRe =
    /^(?:[A-Z0-9\s\-–/&]{3,}|introduction|definition|principle|working|components|architecture|advantages?|disadvantages?|limitations?|applications?|examples?|comparison|conclusion|summary|overview|types|steps|key\s+points)\b/;

  for (let i = 0; i < allLines.length; i++) {
    const { line, confidence } = allLines[i];

    // Subject line (e.g. "PCAC4002 – Cloud and Application Development")
    if (
      i < 3 &&
      !detectedSubject &&
      !explicitQuestionRe.test(line) &&
      !numericQuestionRe.test(line) &&
      !marksHeaderRe.test(line)
    ) {
      detectedSubject = line;
      continue;
    }

    const marksMatch = line.match(marksHeaderRe);
    if (marksMatch && line.length < 48) {
      currentMarks = Number(marksMatch[1]) || currentMarks;
      continue;
    }

    if (moduleHeaderRe.test(line) && line.length < 80) {
      currentModule = line;
      continue;
    }

    const explicitMatch = line.match(explicitQuestionRe);
    const numericMatch = !hasExplicitQMarkers ? line.match(numericQuestionRe) : null;
    const looksLikeAnswerSubheading =
      readingAnswer &&
      numericMatch !== null &&
      (sectionWordRe.test((numericMatch[2] || '').trim()) ||
        (line.length < 55 &&
          !/\?$/.test(line) &&
          !/^(explain|describe|differentiate|compare|what|write|list|state|define|discuss|derive)/i.test(
            (numericMatch[2] || '').trim()
          )));

    const qNum = explicitMatch ? explicitMatch[1] || explicitMatch[2] : numericMatch && !looksLikeAnswerSubheading ? numericMatch[1] : null;
    let qBody = explicitMatch ? (explicitMatch[3] || '').trim() : numericMatch && !looksLikeAnswerSubheading ? (numericMatch[2] || '').trim() : '';

    if (qNum && qBody) {
      if (activeItem) {
        activeItem.answerRaw = activeItem.answerRaw.trim();
        activeItem.answerFormatted = formatRawAnswerForNotes(activeItem.answerRaw);
        items.push(activeItem);
      }

      // Check inline marks like "(16 Marks)", "[8 Marks]", or "Marks: 16"
      let inlineMarks = currentMarks;
      const inlineMarksMatch = qBody.match(/(?:[\[(]\s*(\d{1,2})\s*marks?\s*[\])]|\bmarks?\s*:\s*(\d{1,2}))\s*$/i);
      if (inlineMarksMatch) {
        inlineMarks = Number(inlineMarksMatch[1] || inlineMarksMatch[2]) || inlineMarks;
        qBody = qBody.replace(inlineMarksMatch[0], '').trim();
      }

      activeItem = {
        questionNumber: `Q${qNum}`,
        title: deriveTitleFromQuestion(qBody),
        moduleName: currentModule,
        questionText: qBody,
        marks: inlineMarks,
        answerRaw: '',
        answerFormatted: '',
        sourceType: extract.ocrPages > 0 ? 'ocr' : 'pdf_text',
        ocrConfidence: extract.ocrPages > 0 ? confidence : null,
        needsReview: confidence < 82,
        reviewNote: confidence < 82 ? `Low OCR confidence (${confidence}%) — verify text` : '',
      };
      readingAnswer = false;
      continue;
    }

    if (activeItem) {
      const standaloneMarks = !readingAnswer ? line.match(/^marks?\s*:\s*(\d{1,2})\b/i) : null;
      if (standaloneMarks) {
        activeItem.marks = Number(standaloneMarks[1]) || activeItem.marks;
        continue;
      }

      const ansMatch = line.match(answerMarkerRe);
      if (ansMatch && !readingAnswer) {
        readingAnswer = true;
        if (ansMatch[1]) activeItem.answerRaw += ansMatch[1] + '\n';
        continue;
      }

      if (!readingAnswer && hasExplicitQMarkers && (/^\d{1,2}\.\s+[A-Za-z]/.test(line) || /^(?:[a-z]\)|[•\-*])\s+/i.test(line))) {
        readingAnswer = true;
      }

      if (readingAnswer) {
        activeItem.answerRaw += line + '\n';
      } else {
        const inlineLineMarks = line.match(/\bmarks?\s*:\s*(\d{1,2})\s*$/i);
        let qCont = line;
        if (inlineLineMarks) {
          activeItem.marks = Number(inlineLineMarks[1]) || activeItem.marks;
          qCont = line.replace(inlineLineMarks[0], '').trim();
        }
        if (qCont) {
          activeItem.questionText = `${activeItem.questionText} ${qCont}`.trim();
          activeItem.title = deriveTitleFromQuestion(activeItem.questionText);
        }
      }
    }
  }

  if (activeItem) {
    activeItem.answerRaw = activeItem.answerRaw.trim();
    activeItem.answerFormatted = formatRawAnswerForNotes(activeItem.answerRaw);
    items.push(activeItem);
  }

  return { subject: detectedSubject, items, warnings };
}

function parseSingleColumnQA(
  colText: string,
  fallbackNum: number,
  ocrConfidence: number,
  pageNumber: number,
  colNumber: number
): ParsedQAItem[] {
  const lowConf = ocrConfidence < 82;
  const lines = colText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  // Look for Q.N. or Q N. inside column
  const qIdx = lines.findIndex((l) => /^Q\.?\s*\d{1,3}\b/i.test(l));
  const ansIdx = lines.findIndex((l) => /^ANSWER\s*[:\-]?/i.test(l));

  let title = '';
  let questionNumber = `Q${fallbackNum}`;
  let questionText = '';
  let marks = 8;
  let answerRaw = '';

  if (qIdx >= 0) {
    title = lines.slice(0, qIdx).join(' ').trim();
    const qEnd = ansIdx > qIdx ? ansIdx : Math.min(lines.length, qIdx + 4);
    let qJoined = lines.slice(qIdx, qEnd).join(' ').trim();
    const numMatch = qJoined.match(/^Q\.?\s*(\d{1,3})\s*[.:)\-]?\s*(.*)$/i);
    if (numMatch) {
      questionNumber = `Q${numMatch[1]}`;
      qJoined = numMatch[2].trim();
    }
    const marksMatch = qJoined.match(/[\[(]?\s*(\d{1,2})\s*Marks?\s*[\])]?/i);
    if (marksMatch) {
      const parsedM = Number(marksMatch[1]);
      marks = [2, 3, 4, 5, 6, 8, 10, 12, 14, 15, 16, 20, 25, 30].includes(parsedM) ? parsedM : 16;
      qJoined = qJoined.replace(marksMatch[0], '').trim();
    }
    questionText = qJoined;
    if (ansIdx >= 0) {
      const afterAns = lines[ansIdx].replace(/^ANSWER\s*[:\-]?\s*/i, '').trim();
      const rest = lines.slice(ansIdx + 1);
      answerRaw = [afterAns, ...rest].filter(Boolean).join('\n');
    } else if (qEnd < lines.length) {
      answerRaw = lines.slice(qEnd).join('\n');
    }
  } else {
    title = lines[0].slice(0, 70);
    questionText = lines[0];
    answerRaw = lines.slice(1).join('\n');
  }

  return [
    {
      questionNumber,
      title: title || deriveTitleFromQuestion(questionText),
      moduleName: '',
      questionText: questionText || title || `Column ${colNumber} (Page ${pageNumber})`,
      marks,
      answerRaw,
      answerFormatted: formatRawAnswerForNotes(answerRaw),
      sourceType: 'ocr',
      ocrConfidence,
      needsReview: lowConf || !questionText,
      reviewNote: lowConf ? `Page ${pageNumber} col ${colNumber}: OCR ${ocrConfidence}% — verify accuracy` : '',
    },
  ];
}

export function deriveTitleFromQuestion(question: string): string {
  const cleaned = question
    .replace(/^(explain|describe|differentiate|compare|what is|what are|write short notes on|write|list|state|define|discuss|derive)\s+/i, '')
    .replace(/[?.!]+$/, '')
    .trim();
  const words = cleaned.split(/\s+/).slice(0, 7);
  return words.join(' ').toUpperCase();
}

/**
 * Parses raw pasted text containing multiple questions or Q&A pairs.
 */
export function parsePastedQuestionsOrQA(
  rawText: string,
  defaultMarks = 8,
  mode: 'questions' | 'qa' = 'qa'
): ParsedQAItem[] {
  const fakeExtract: PdfExtractResult = {
    fileName: 'pasted.txt',
    pageCount: 1,
    ocrPages: 0,
    pages: [
      {
        pageNumber: 1,
        mode: 'text',
        text: rawText,
        confidence: 100,
        columnsDetected: 1,
      },
    ],
  };

  if (mode === 'questions') {
    const lines = rawText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = parseExtractedDocument(fakeExtract).items;
    if (parsed.length > 0) return parsed;
    return lines.map((line, i) => ({
      questionNumber: `Q${i + 1}`,
      title: deriveTitleFromQuestion(line),
      moduleName: '',
      questionText: line,
      marks: defaultMarks,
      answerRaw: '',
      answerFormatted: '',
      sourceType: 'pasted',
      ocrConfidence: null,
      needsReview: false,
      reviewNote: '',
    }));
  }

  const parsed = parseExtractedDocument(fakeExtract).items;
  if (parsed.length > 0) {
    return parsed.map((item) => ({ ...item, sourceType: 'pasted' }));
  }

  return [
    {
      questionNumber: 'Q1',
      title: deriveTitleFromQuestion(rawText.slice(0, 80)),
      moduleName: '',
      questionText: 'Pasted Study Notes',
      marks: defaultMarks,
      answerRaw: rawText.trim(),
      answerFormatted: formatRawAnswerForNotes(rawText),
      sourceType: 'pasted',
      ocrConfidence: null,
      needsReview: false,
      reviewNote: '',
    },
  ];
}

export function parsedItemsToEntries(projectId: string, items: ParsedQAItem[], startOrder = 0): QAEntry[] {
  const now = new Date().toISOString();
  return items.map((item, idx) => ({
    id: uuidv4(),
    projectId,
    positionOrder: startOrder + idx,
    moduleName: item.moduleName,
    questionNumber: item.questionNumber,
    title: item.title,
    questionText: item.questionText,
    marks: item.marks,
    answerRaw: item.answerRaw,
    answerFormatted: item.answerFormatted,
    sourceType: item.sourceType,
    aiStatus: 'none',
    ocrConfidence: item.ocrConfidence,
    needsReview: item.needsReview,
    reviewNote: item.reviewNote,
    styleOverrides: {},
    diagrams: [],
    createdAt: now,
    updatedAt: now,
  }));
}
