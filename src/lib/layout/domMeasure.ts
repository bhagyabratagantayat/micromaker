import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { renderSingleQuestionMeasureHtml } from '@/lib/export/htmlRenderer';
import { computeColumnSpaceBudget } from '@/lib/layout/paginator';
import { Project, QAEntry } from '@/types/micro-notes';

const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export interface MeasuredQuestionFit {
  renderedHeightPx: number;
  columnHeightPx: number;
  columnWidthPx: number;
  fits: boolean;
  overflowPx: number;
  usedFallbackEstimate: boolean;
}

/**
 * Renders a single atomic question block inside Headless Chrome using the exact final PDF CSS
 * and measures its true pixel height against the assigned A4 column height.
 */
export async function measureEntryRenderedHeight(
  project: Project,
  entry: QAEntry
): Promise<MeasuredQuestionFit> {
  const budget = computeColumnSpaceBudget(project, entry.id);

  if (!fs.existsSync(CHROME_PATH)) {
    const { paginateProject } = await import('@/lib/layout/paginator');
    const singleProj: Project = { ...project, entries: [entry] };
    const lay = paginateProject(singleProj);
    const est = lay.pages[0]?.columns[0]?.usedHeightPx ?? 0;
    return {
      renderedHeightPx: Math.ceil(est),
      columnHeightPx: Math.round(budget.columnHeightPx),
      columnWidthPx: Math.round(budget.columnWidthPx),
      fits: est <= budget.columnHeightPx,
      overflowPx: Math.max(0, Math.ceil(est - budget.columnHeightPx)),
      usedFallbackEstimate: true,
    };
  }

  const html = renderSingleQuestionMeasureHtml(project, entry, budget.columnWidthPx);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 });
    await page.emulateMediaType('print');
    const measured = await page.evaluate(() => {
      const box = document.getElementById('measure-qa-unit');
      if (!box) return { height: 0 };
      const rect = box.getBoundingClientRect();
      return { height: Math.ceil(rect.height) };
    });

    const renderedHeightPx = measured.height;
    const colH = Math.round(budget.columnHeightPx);
    return {
      renderedHeightPx,
      columnHeightPx: colH,
      columnWidthPx: Math.round(budget.columnWidthPx),
      fits: renderedHeightPx <= colH,
      overflowPx: Math.max(0, renderedHeightPx - colH),
      usedFallbackEstimate: false,
    };
  } finally {
    await browser.close();
  }
}
