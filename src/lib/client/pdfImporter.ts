'use client';

import {
  parseExtractedDocument,
  ParsedQAItem,
  PdfExtractResult,
} from '@/lib/import/parser';
import { validateClientUploadedFile } from '@/lib/client/security';

const MAX_AUTO_OCR_PAGES = 15;
const MAX_BATCH_IMAGES = 25;

export interface BrowserImportOutcome {
  subject: string;
  items: ParsedQAItem[];
  pageCount: number;
  ocrPages: number;
  warnings: string[];
}

async function ocrCanvasWithTesseract(
  canvas: HTMLCanvasElement,
  lang: 'eng' | 'hin' | 'eng+hin'
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang);
  try {
    const result = await worker.recognize(canvas);
    const text = (result.data?.text || '').trim();
    const confidence = Math.round(Number(result.data?.confidence ?? 0) * 10) / 10;
    return { text, confidence };
  } finally {
    await worker.terminate();
  }
}

function reconstructLinesFromPdfItems(
  items: Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>
): string {
  type TextToken = { str: string; x: number; y: number };
  const tokens: TextToken[] = [];
  for (const item of items) {
    const text = (item.str || '').replace(/\u0000/g, '');
    if (!text.trim()) continue;
    const tr = item.transform || [1, 0, 0, 1, 0, 0];
    tokens.push({ str: text, x: Number(tr[4] || 0), y: Number(tr[5] || 0) });
  }
  if (tokens.length === 0) return '';

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  tokens.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: string[] = [];
  let currentY = tokens[0].y;
  let lineTokens: TextToken[] = [];

  for (const tok of tokens) {
    if (Math.abs(tok.y - currentY) > 4.0) {
      lineTokens.sort((a, b) => a.x - b.x);
      const lineStr = lineTokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
      if (lineStr) lines.push(lineStr);
      currentY = tok.y;
      lineTokens = [tok];
    } else {
      lineTokens.push(tok);
    }
  }
  if (lineTokens.length > 0) {
    lineTokens.sort((a, b) => a.x - b.x);
    const lineStr = lineTokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
    if (lineStr) lines.push(lineStr);
  }

  return lines.join('\n');
}

export async function importPdfInBrowser(
  file: File,
  options: {
    ocrLang?: 'eng' | 'hin' | 'eng+hin';
    enableOcrForScanned?: boolean;
    onProgress?: (msg: string) => void;
  } = {}
): Promise<BrowserImportOutcome> {
  const { ocrLang = 'eng+hin', enableOcrForScanned = true, onProgress } = options;

  const check = await validateClientUploadedFile(file, ['.pdf']);
  if (!check.ok) throw new Error(check.error);

  onProgress?.('Opening PDF inside browser...');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const task = pdfjs.getDocument({ data: new Uint8Array(check.buffer) });
  let pdfDoc;
  try {
    pdfDoc = await task.promise;
  } catch (err) {
    await task.destroy().catch(() => {});
    const msg = err instanceof Error ? err.message : '';
    if (/password/i.test(msg)) {
      throw new Error('This PDF is password-protected. Unlock it before importing.');
    }
    throw new Error('Could not read PDF. The file may be corrupted or unsupported.');
  }

  const pages: PdfExtractResult['pages'] = [];
  const warnings: string[] = [];
  let ocrPages = 0;

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      onProgress?.(`Extracting page ${pageNum} of ${pdfDoc.numPages}...`);
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const extractedText = reconstructLinesFromPdfItems(
        textContent.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>
      );

      if (extractedText.trim().length >= 80) {
        pages.push({
          pageNumber: pageNum,
          mode: 'text',
          text: extractedText,
          confidence: 100,
          columnsDetected: 1,
        });
        page.cleanup();
        continue;
      }

      if (!enableOcrForScanned) {
        pages.push({
          pageNumber: pageNum,
          mode: 'text',
          text: extractedText,
          confidence: 100,
          columnsDetected: 1,
        });
        warnings.push(`Page ${pageNum} appears scanned and OCR was skipped.`);
        page.cleanup();
        continue;
      }

      if (ocrPages >= MAX_AUTO_OCR_PAGES) {
        warnings.push(
          `Page ${pageNum} skipped for browser OCR (capped at ${MAX_AUTO_OCR_PAGES} scanned pages per PDF to protect browser memory).`
        );
        page.cleanup();
        continue;
      }

      ocrPages++;
      onProgress?.(`Running local browser OCR (${ocrLang}) on scanned page ${pageNum}/${pdfDoc.numPages}...`);
      const baseVp = page.getViewport({ scale: 1 });
      const targetScale = Math.max(1.2, Math.min(2.0, 2200 / Math.max(1, baseVp.width)));
      const viewport = page.getViewport({ scale: targetScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Canvas unavailable for browser OCR.');
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;

      const ocrRes = await ocrCanvasWithTesseract(canvas, ocrLang);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      const merged = [extractedText.trim(), ocrRes.text].filter(Boolean).join('\n');
      pages.push({
        pageNumber: pageNum,
        mode: 'ocr',
        text: merged,
        confidence: ocrRes.confidence,
        columnsDetected: 1,
      });
    }
  } finally {
    await task.destroy().catch(() => {});
  }

  const totalTextChars = pages.reduce((acc, p) => acc + p.text.trim().length, 0);
  if (totalTextChars < 8) {
    throw new Error(
      enableOcrForScanned
        ? 'Could not extract readable text from this PDF (even after OCR). Upload a clearer PDF or enable OCR.'
        : 'This PDF appears scanned or contains no selectable text. Enable OCR and try again.'
    );
  }

  const parsed = parseExtractedDocument({
    fileName: file.name,
    pageCount: pdfDoc.numPages,
    ocrPages,
    pages,
  });

  if (parsed.items.length === 0) {
    throw new Error('No questions or study blocks could be extracted from this PDF.');
  }

  return {
    subject: parsed.subject,
    items: parsed.items,
    pageCount: pdfDoc.numPages,
    ocrPages,
    warnings: [...warnings, ...parsed.warnings],
  };
}

export async function importImagesOcrInBrowser(
  files: File[],
  options: {
    ocrLang?: 'eng' | 'hin' | 'eng+hin';
    onProgress?: (msg: string) => void;
  } = {}
): Promise<BrowserImportOutcome> {
  const { ocrLang = 'eng+hin', onProgress } = options;
  if (!files || files.length === 0) throw new Error('Select at least one image file.');
  if (files.length > MAX_BATCH_IMAGES) {
    throw new Error(`Maximum ${MAX_BATCH_IMAGES} images per batch upload.`);
  }

  const allowed = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'];
  const pages: PdfExtractResult['pages'] = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const check = await validateClientUploadedFile(f, allowed);
    if (!check.ok) throw new Error(`${f.name}: ${check.error}`);

    onProgress?.(`Running browser OCR (${ocrLang}) on image ${i + 1} of ${files.length}...`);
    const blobUrl = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Could not decode ${f.name}`));
        el.src = blobUrl;
      });
      const scale = img.width < 1000 ? 1.8 : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable for OCR');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const ocrRes = await ocrCanvasWithTesseract(canvas, ocrLang);
      canvas.width = 0;
      canvas.height = 0;

      pages.push({
        pageNumber: i + 1,
        mode: 'ocr',
        text: ocrRes.text,
        confidence: ocrRes.confidence,
        columnsDetected: 1,
      });
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  const totalOcrChars = pages.reduce((acc, p) => acc + p.text.trim().length, 0);
  if (totalOcrChars < 8) {
    throw new Error('Could not detect readable text in these images. Upload sharper photos or enter text directly.');
  }

  const parsed = parseExtractedDocument({
    fileName: files[0].name,
    pageCount: pages.length,
    ocrPages: pages.length,
    pages,
  });

  if (parsed.items.length === 0) {
    throw new Error('No questions or text blocks were extracted from the uploaded images.');
  }

  return {
    subject: parsed.subject,
    items: parsed.items,
    pageCount: pages.length,
    ocrPages: pages.length,
    warnings: parsed.warnings,
  };
}
