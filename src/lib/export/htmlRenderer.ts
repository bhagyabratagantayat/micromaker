import fs from 'node:fs';
import { getAssetById } from '@/lib/db';
import {
  entryToBlocks,
  LayoutBlock,
  LayoutResult,
  paginateProject,
  QuestionGroup,
  resolveFontCss,
} from '@/lib/layout/paginator';
import { sanitizeSvgMarkup } from '@/lib/security';
import { Project, QAEntry } from '@/types/micro-notes';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveDiagramSrc(url?: string): string {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  const match = url.match(/\/api\/assets\/([a-zA-Z0-9-]+)/);
  if (match) {
    const asset = getAssetById(match[1]);
    if (asset && fs.existsSync(asset.file_path)) {
      const b64 = fs.readFileSync(asset.file_path).toString('base64');
      return `data:${asset.mime_type};base64,${b64}`;
    }
  }
  return url;
}

function renderBlockHtml(block: LayoutBlock, accentColor: string, printMonochrome: boolean): string {
  const s = block.style;
  const fontStack = resolveFontCss(s.fontFamily);
  const accent = printMonochrome ? '#000000' : accentColor;
  const borderNeutral = printMonochrome ? '#262626' : '#cbd5e1';

  const baseStyle = [
    `font-family: ${fontStack}`,
    `font-size: ${s.fontSizePt}pt`,
    `line-height: ${s.lineHeight}`,
    `letter-spacing: ${s.letterSpacing}px`,
    `color: ${printMonochrome ? '#000000' : s.textColor}`,
    `background-color: ${printMonochrome ? 'transparent' : s.highlightColor}`,
    `text-align: ${s.textAlign}`,
    `padding: ${s.paddingPx}px`,
    `margin: ${s.marginPx}px 0 ${s.paragraphSpacing}px 0`,
    `font-weight: ${s.bold ? '700' : '400'}`,
    `font-style: ${s.italic ? 'italic' : 'normal'}`,
    `text-decoration: ${s.underline ? 'underline' : 'none'}`,
    s.offsetX || s.offsetY ? `transform: translate(${s.offsetX}px, ${s.offsetY}px)` : '',
    'overflow-wrap: anywhere',
    'word-break: normal',
    'max-width: 100%',
    'box-sizing: border-box',
  ]
    .filter(Boolean)
    .join('; ');

  if (block.kind === 'question-header') {
    const modHtml = block.moduleName
      ? `<div style="font-size:${Math.max(7, s.fontSizePt * 0.85)}pt;font-weight:700;text-transform:uppercase;letter-spacing:0.3px;color:${accent};margin-bottom:1.5px;">${escapeHtml(
          block.moduleName
        )}</div>`
      : '';
    const titleSizePt =
      block.style.fontSizePt >= 12 ? Math.max(8, block.style.fontSizePt * 0.9) : s.headingSizePt;
    const titleHtml = block.title
      ? `<div style="font-size:${titleSizePt}pt;font-weight:700;text-transform:uppercase;color:${accent};margin-bottom:2px;line-height:1.18;overflow-wrap:anywhere;">${escapeHtml(
          block.title
        )}</div>`
      : '';
    return `
      <div style="${baseStyle}; padding-top: 2px; margin-top: 0;">
        ${modHtml}
        ${titleHtml}
        <div style="font-weight:700;line-height:1.22;">${escapeHtml(block.text)}</div>
        <div style="font-size:${Math.max(7, s.fontSizePt * 0.9)}pt;margin-top:2px;display:flex;justify-content:space-between;border-bottom:0.6px solid ${borderNeutral};padding-bottom:1.5px;">
          <span><strong>Marks:</strong> ${block.marks ?? 8}</span>
          <span style="font-weight:700;">Answer:</span>
        </div>
      </div>
    `;
  }

  if (block.kind === 'continuation-header') {
    return `<div style="font-family:${fontStack};font-size:${Math.max(
      7,
      s.fontSizePt * 0.88
    )}pt;font-weight:700;font-style:italic;color:${accent};border-bottom:0.5px solid ${borderNeutral};margin-bottom:3px;padding-bottom:1px;">${escapeHtml(
      block.text
    )}</div>`;
  }

  if (block.kind === 'section-heading') {
    return `<div style="${baseStyle};font-weight:700;color:${accent};margin-top:${Math.max(
      2,
      s.paragraphSpacing + 1
    )}px;margin-bottom:1px;">${escapeHtml(block.text)}</div>`;
  }

  if (block.kind === 'formula') {
    return `<div style="${baseStyle};font-weight:600;padding:2px 4px;border-left:1.5px solid ${accent};background:${
      printMonochrome ? '#ffffff' : '#eff6ff'
    };">${escapeHtml(block.text)}</div>`;
  }

  if (block.kind === 'list-item') {
    return `<div style="${baseStyle};padding-left:${s.paddingPx + 5}px;">${escapeHtml(block.text)}</div>`;
  }

  if (block.kind === 'diagram' && block.diagram) {
    const d = block.diagram;
    const alignCss = d.align === 'left' ? 'flex-start' : d.align === 'right' ? 'flex-end' : 'center';
    const wPct = Math.min(100, Math.max(30, d.widthPercent || 85));
    const visual =
      d.type === 'svg' && d.svgMarkup
        ? `<div style="width:${wPct}%;">${sanitizeSvgMarkup(d.svgMarkup)}</div>`
        : d.url
          ? `<img src="${escapeHtml(resolveDiagramSrc(d.url))}" style="width:${wPct}%;height:auto;max-height:220px;object-fit:contain;border:0.5px solid ${borderNeutral};" alt="${escapeHtml(
              d.caption || 'Diagram'
            )}" />`
          : '';
    const cap = d.caption
      ? `<div style="font-size:${Math.max(7, s.fontSizePt * 0.84)}pt;font-style:italic;margin-top:2px;text-align:center;">${escapeHtml(
          d.caption
        )}</div>`
      : '';
    return `<div style="display:flex;flex-direction:column;align-items:${alignCss};margin:4px 0;transform:translate(${
      d.offsetX || 0
    }px, ${d.offsetY || 0}px);">${visual}${cap}</div>`;
  }

  return `<div style="${baseStyle}">${escapeHtml(block.text)}</div>`;
}

function renderQuestionGroupHtml(
  group: QuestionGroup,
  groupIdx: number,
  totalGroups: number,
  accent: string,
  printMonochrome: boolean,
  questionSpacingPx: number
): string {
  const borderCol = printMonochrome ? '#171717' : '#94a3b8';
  const topBorder = groupIdx > 0 ? `border-top: 0.75px solid ${borderCol}; padding-top: 4px;` : '';
  const marginBottom = groupIdx < totalGroups - 1 ? `margin-bottom: ${questionSpacingPx}px;` : '';
  const inner = group.blocks.map((b) => renderBlockHtml(b, accent, printMonochrome)).join('\n');
  return `<div class="qa-section" style="${topBorder}${marginBottom}">${inner}</div>`;
}

export function renderSingleQuestionMeasureHtml(
  project: Project,
  entry: QAEntry,
  columnWidthPx: number
): string {
  const ps = project.pageSettings;
  const accent = ps.printMonochrome ? '#000000' : ps.accentColor;
  const blocks = entryToBlocks(entry, ps, project.textStyle, columnWidthPx);
  const blocksHtml = blocks.map((b) => renderBlockHtml(b, accent, ps.printMonochrome)).join('\n');
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" />
<style>
  html, body { margin: 0; padding: 0; background: #fff; }
  #measure-qa-unit { width: ${columnWidthPx}px; box-sizing: border-box; }
  #measure-qa-unit * { box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; }
</style>
</head>
<body><div id="measure-qa-unit">${blocksHtml}</div></body>
</html>`;
}

export function renderProjectToPrintHtml(project: Project, existingLayout?: LayoutResult): {
  html: string;
  layout: LayoutResult;
} {
  const layout = existingLayout ?? paginateProject(project);
  const ps = project.pageSettings;
  const accent = ps.printMonochrome ? '#000000' : ps.accentColor;
  const dividerColor = ps.printMonochrome ? '#262626' : '#94a3b8';
  const fontStack = resolveFontCss(project.textStyle.fontFamily);

  const pagesHtml = layout.pages
    .map((page) => {
      const headerHtml = ps.showHeaderTitle
        ? `<div class="page-header" style="height:${layout.headerHeightMm}mm;border-bottom:0.6px solid ${dividerColor};display:flex;justify-content:space-between;align-items:center;font-size:8pt;font-family:${fontStack};color:#000000;margin-bottom:1.5mm;">
            <span style="font-weight:700;">${escapeHtml(project.title)}</span>
            <span>${escapeHtml(project.subject || 'Micro Notes · A4 Study Sheet')}</span>
          </div>`
        : '';

      const footerHtml = ps.showPageNumbers
        ? `<div class="page-footer" style="height:${layout.footerHeightMm}mm;border-top:0.5px solid ${dividerColor};display:flex;justify-content:space-between;align-items:center;font-size:7.5pt;font-family:${fontStack};color:#171717;margin-top:1.5mm;">
            <span>Micro Notes · A4 (210 × 297 mm)</span>
            <span>Page ${page.pageNumber} of ${layout.totalPages}</span>
          </div>`
        : '';

      const colsHtml = page.columns
        .map((col, idx) => {
          const divider =
            ps.showColumnDividers && idx < page.columns.length - 1
              ? `border-right: 0.6px solid ${dividerColor}; padding-right: ${ps.columnGapMm / 2}mm; margin-right: ${
                  ps.columnGapMm / 2
                }mm;`
              : idx < page.columns.length - 1
                ? `margin-right: ${ps.columnGapMm}mm;`
                : '';

          const contentHtml =
            col.questionGroups && col.questionGroups.length > 0
              ? col.questionGroups
                  .map((g, gIdx) =>
                    renderQuestionGroupHtml(
                      g,
                      gIdx,
                      col.questionGroups.length,
                      accent,
                      ps.printMonochrome,
                      ps.questionSpacingPx ?? 6
                    )
                  )
                  .join('\n')
              : col.blocks.map((b) => renderBlockHtml(b, accent, ps.printMonochrome)).join('\n');

          return `<div class="a4-col" style="width:${layout.columnWidthMm}mm;height:${layout.columnHeightMm}mm;overflow:hidden;box-sizing:content-box;${divider}">${contentHtml}</div>`;
        })
        .join('\n');

      return `
        <section class="a4-page" style="
          width: ${ps.widthMm}mm;
          height: ${ps.heightMm}mm;
          padding: ${ps.marginTopMm}mm ${ps.marginRightMm}mm ${ps.marginBottomMm}mm ${ps.marginLeftMm}mm;
          box-sizing: border-box;
          background: #ffffff;
          display: flex;
          flex-direction: column;
          page-break-after: always;
          break-after: page;
        ">
          ${headerHtml}
          <div class="a4-columns-row" style="display:flex;flex-direction:row;flex:1;align-items:flex-start;">
            ${colsHtml}
          </div>
          ${footerHtml}
        </section>
      `;
    })
    .join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(project.title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .a4-page:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    .a4-col * {
      box-sizing: border-box;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;

  return { html, layout };
}
