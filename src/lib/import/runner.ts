import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { PdfExtractResult } from '@/lib/import/parser';

const execFileAsync = promisify(execFile);

const PYTHON_BIN = process.env.PYTHON_BIN || '/opt/anaconda3/bin/python3';
const SCRIPT_PATH = path.join(process.cwd(), 'scripts', 'pdf_tools.py');

export async function runPdfExtract(pdfPath: string): Promise<PdfExtractResult> {
  const { stdout } = await execFileAsync(PYTHON_BIN, [SCRIPT_PATH, 'extract-pdf', pdfPath], {
    maxBuffer: 50 * 1024 * 1024,
    timeout: 240000,
  });
  const parsed = JSON.parse(stdout);
  if (parsed.error) throw new Error(parsed.error);
  return parsed as PdfExtractResult;
}

export async function runImageOcr(imagePath: string): Promise<{
  fileName: string;
  width: number;
  height: number;
  text: string;
  confidence: number;
  columnsDetected: number;
  columns: string[];
}> {
  const { stdout } = await execFileAsync(PYTHON_BIN, [SCRIPT_PATH, 'ocr-image', imagePath], {
    maxBuffer: 20 * 1024 * 1024,
    timeout: 120000,
  });
  const parsed = JSON.parse(stdout);
  if (parsed.error) throw new Error(parsed.error);
  return parsed;
}

export async function runRenderPng(
  pdfPath: string,
  outputDir: string,
  dpi: 150 | 300 | 600,
  makeZip: boolean
): Promise<{
  pageCount: number;
  dpi: number;
  pages: Array<{
    pageNumber: number;
    fileName: string;
    filePath: string;
    widthPx: number;
    heightPx: number;
    fileSize: number;
  }>;
  zipPath: string | null;
  zipSize: number;
  bundleZipPath: string | null;
  bundleZipSize: number;
}> {
  const { stdout } = await execFileAsync(
    PYTHON_BIN,
    [SCRIPT_PATH, 'render-png', pdfPath, outputDir, String(dpi), makeZip ? 'true' : 'false'],
    {
      maxBuffer: 20 * 1024 * 1024,
      timeout: 240000,
    }
  );
  const parsed = JSON.parse(stdout);
  if (parsed.error) throw new Error(parsed.error);
  return parsed;
}

export async function runInspectPdf(pdfPath: string): Promise<{
  fileName: string;
  pageCount: number;
  uniqueFonts: string[];
  pages: Array<{
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    textLength: number;
    isSearchableText: boolean;
    fontCount: number;
    fonts: string[];
    imageCount: number;
  }>;
}> {
  const { stdout } = await execFileAsync(PYTHON_BIN, [SCRIPT_PATH, 'inspect-pdf', pdfPath], {
    maxBuffer: 20 * 1024 * 1024,
    timeout: 60000,
  });
  const parsed = JSON.parse(stdout);
  if (parsed.error) throw new Error(parsed.error);
  return parsed;
}
