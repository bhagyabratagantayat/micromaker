import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { v4 as uuidv4 } from 'uuid';
import { recordExport } from '@/lib/db';
import { renderProjectToPrintHtml } from '@/lib/export/htmlRenderer';
import { runInspectPdf, runRenderPng } from '@/lib/import/runner';
import { Project } from '@/types/micro-notes';

const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const EXPORTS_DIR = path.join(process.cwd(), 'storage', 'exports');

function sanitizeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'micro_notes'
  );
}

/**
 * Generates a genuine vector PDF at exact A4 dimensions (210 × 297 mm) using headless Chrome.
 */
export async function generateProjectPdf(project: Project): Promise<{
  exportId: string;
  filePath: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  inspection: Awaited<ReturnType<typeof runInspectPdf>>;
}> {
  if (!fs.existsSync(EXPORTS_DIR)) fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Google Chrome executable not found at ${CHROME_PATH}`);
  }

  const { html, layout } = renderProjectToPrintHtml(project);
  const slug = sanitizeSlug(project.title);
  const batchId = uuidv4().slice(0, 8);
  const fileName = `${slug}_${batchId}.pdf`;
  const filePath = path.join(EXPORTS_DIR, fileName);

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 60000 });
    await page.emulateMediaType('print');
    await page.pdf({
      path: filePath,
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });
  } finally {
    await browser.close();
  }

  const fileSize = fs.statSync(filePath).size;
  const inspection = await runInspectPdf(filePath);
  const rec = recordExport({
    projectId: project.id,
    format: 'pdf',
    dpi: 300,
    pageCount: inspection.pageCount || layout.totalPages,
    filePath,
    fileName,
    fileSize,
    metadata: {
      uniqueFonts: inspection.uniqueFonts,
      columns: project.pageSettings.columns,
      fontSize: project.textStyle.fontSize,
    },
  });

  return {
    exportId: rec.id,
    filePath,
    fileName,
    fileSize,
    pageCount: inspection.pageCount,
    inspection,
  };
}

/**
 * Generates PDF + renders every page directly to Ultra-HD PNG (150 / 300 / 600 DPI) + optional ZIP.
 */
export async function generateProjectPngs(
  project: Project,
  dpi: 150 | 300 | 600 = 300,
  includeZip = true
) {
  const pdfResult = await generateProjectPdf(project);
  const batchId = uuidv4().slice(0, 8);
  const slug = sanitizeSlug(project.title);
  const outDir = path.join(EXPORTS_DIR, `${slug}_${dpi}dpi_${batchId}`);

  const rendered = await runRenderPng(pdfResult.filePath, outDir, dpi, includeZip);

  const pageRecords = rendered.pages.map((p) =>
    recordExport({
      projectId: project.id,
      format: 'png',
      dpi,
      pageCount: rendered.pageCount,
      filePath: p.filePath,
      fileName: p.fileName,
      fileSize: p.fileSize,
      metadata: {
        pageNumber: p.pageNumber,
        widthPx: p.widthPx,
        heightPx: p.heightPx,
        batchDir: outDir,
      },
    })
  );

  let zipExportId: string | null = null;
  if (rendered.zipPath && fs.existsSync(rendered.zipPath)) {
    const zRec = recordExport({
      projectId: project.id,
      format: 'zip',
      dpi,
      pageCount: rendered.pageCount,
      filePath: rendered.zipPath,
      fileName: path.basename(rendered.zipPath),
      fileSize: rendered.zipSize,
      metadata: { pageCount: rendered.pageCount, bundleType: 'png_only' },
    });
    zipExportId = zRec.id;
  }

  let bundleZipExportId: string | null = null;
  if (rendered.bundleZipPath && fs.existsSync(rendered.bundleZipPath)) {
    const bzRec = recordExport({
      projectId: project.id,
      format: 'zip',
      dpi,
      pageCount: rendered.pageCount,
      filePath: rendered.bundleZipPath,
      fileName: path.basename(rendered.bundleZipPath),
      fileSize: rendered.bundleZipSize,
      metadata: { pageCount: rendered.pageCount, bundleType: 'pdf_and_png' },
    });
    bundleZipExportId = bzRec.id;
  }

  return {
    pdfExportId: pdfResult.exportId,
    pdfDownloadUrl: `/api/exports/${pdfResult.exportId}/download`,
    dpi,
    pageCount: rendered.pageCount,
    zipExportId,
    bundleZipExportId,
    pages: rendered.pages.map((p, idx) => ({
      ...p,
      exportId: pageRecords[idx].id,
      downloadUrl: `/api/exports/${pageRecords[idx].id}/download`,
    })),
    zipDownloadUrl: zipExportId ? `/api/exports/${zipExportId}/download` : null,
    bundleZipDownloadUrl: bundleZipExportId ? `/api/exports/${bundleZipExportId}/download` : null,
  };
}
