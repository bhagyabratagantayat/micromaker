import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { PdfExtractResult } from '@/lib/import/parser';

const execFileAsync = promisify(execFile);

const PYTHON_BIN = process.env.PYTHON_BIN || '/opt/anaconda3/bin/python3';
const SCRIPT_PATH = path.join(process.cwd(), 'scripts', 'pdf_tools.py');

async function execPdfTools<T>(args: string[], maxBuffer: number, timeout: number): Promise<T> {
  try {
    const { stdout } = await execFileAsync(PYTHON_BIN, [SCRIPT_PATH, ...args], {
      maxBuffer,
      timeout,
    });
    const parsed = JSON.parse(stdout);
    if (parsed.error) throw new Error(parsed.error);
    return parsed as T;
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string };
    if (execErr.stdout) {
      try {
        const parsedErr = JSON.parse(execErr.stdout);
        if (parsedErr.error) throw new Error(String(parsedErr.error));
      } catch (jsonErr) {
        if (jsonErr instanceof Error && jsonErr.message !== execErr.stdout) {
          throw jsonErr;
        }
      }
    }
    throw err instanceof Error ? err : new Error('PDF processing command failed');
  }
}

export async function runPdfExtract(pdfPath: string, ocrLang = 'eng+hin'): Promise<PdfExtractResult> {
  const safeLang = /^[a-z_+]{3,15}$/i.test(ocrLang) ? ocrLang : 'eng+hin';
  return execPdfTools<PdfExtractResult>(['extract-pdf', pdfPath, safeLang], 50 * 1024 * 1024, 600000);
}

export async function runImageOcr(
  imagePath: string,
  ocrLang = 'eng+hin'
): Promise<{
  fileName: string;
  width: number;
  height: number;
  text: string;
  confidence: number;
  columnsDetected: number;
  columns: string[];
}> {
  const safeLang = /^[a-z_+]{3,15}$/i.test(ocrLang) ? ocrLang : 'eng+hin';
  return execPdfTools(['ocr-image', imagePath, safeLang], 20 * 1024 * 1024, 120000);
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
  return execPdfTools(
    ['render-png', pdfPath, outputDir, String(dpi), makeZip ? 'true' : 'false'],
    20 * 1024 * 1024,
    240000
  );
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
  return execPdfTools(['inspect-pdf', pdfPath], 20 * 1024 * 1024, 60000);
}
