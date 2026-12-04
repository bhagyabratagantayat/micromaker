import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { generateSpaceAwareMicroAnswer } from '../src/lib/ai';
import { createProject, deleteProject, getProject, listProjects, updateProject } from '../src/lib/db';
import { renderProjectToPrintHtml } from '../src/lib/export/htmlRenderer';
import { generateProjectPdf, generateProjectPngs } from '../src/lib/export/pdfEngine';
import { measureEntryRenderedHeight } from '../src/lib/layout/domMeasure';
import { paginateProject } from '../src/lib/layout/paginator';
import { Project, QAEntry } from '../src/types/micro-notes';

const PYTHON_BIN = process.env.PYTHON_BIN || '/opt/anaconda3/bin/python3';
const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const QA_DIR =
  '/Users/sibasundarmohanty/.gemini/antigravity/brain/8a671a4b-5a24-438a-9aed-7a080f11738d/qa_4col_artifacts';

function makeQA(
  projectId: string,
  idx: number,
  marks: number,
  title: string,
  questionText: string,
  answerFormatted: string
): QAEntry {
  const now = new Date().toISOString();
  return {
    id: `qa-item-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    projectId,
    positionOrder: idx - 1,
    moduleName: '',
    questionNumber: `Q${idx}`,
    title,
    questionText,
    marks,
    answerRaw: answerFormatted,
    answerFormatted,
    sourceType: 'manual',
    aiStatus: 'none',
    ocrConfidence: null,
    needsReview: false,
    reviewNote: '',
    styleOverrides: {},
    diagrams: [],
    createdAt: now,
    updatedAt: now,
  };
}

function shortAnswer(topic: string, extra = ''): string {
  return [
    '1. Definition',
    `${topic} provides controlled operation and high reliability in industrial systems.`,
    '2. Key Points',
    'a) Compact modular design with fast response.',
    'b) High efficiency and low maintenance cost.',
    extra ? `3. Formula\n${extra}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function long16MarkAnswer(topic: string): string {
  return [
    '1. Introduction',
    `${topic} is a core engineering concept used to achieve precise performance, isolation, and scalability across modern systems.`,
    '2. Principle of Operation',
    'Ns = 120f / P',
    'a) Operates by balancing input energy and feedback control.',
    'b) Maintains synchronized response under varying load.',
    '3. Main Components',
    'a) Input Controller: Validates incoming signals and parameters.',
    'b) Processing Core: Executes primary conversion and regulation.',
    'c) Output Stage: Delivers conditioned output to the load.',
    'd) Protection Unit: Prevents overload and thermal faults.',
    '4. Working Operation',
    'a) Signal enters through input stage and passes filtering.',
    'b) Control loop computes error and adjusts drive parameters.',
    'c) Output actuator responds with smooth torque/rate control.',
    '5. Advantages',
    'a) High operational efficiency and steady accuracy.',
    'b) Reduced mechanical wear and reliable fault isolation.',
    '6. Applications',
    'a) Electric traction, industrial automation, and power plants.',
    '7. Conclusion',
    `${topic} ensures dependable, controllable, and efficient operation.`,
  ].join('\n');
}

async function checkDomZeroOverlapAndMonochrome(project: Project) {
  const { html, layout } = renderProjectToPrintHtml(project);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.emulateMediaType('print');
    const checks = await page.evaluate(`(() => {
      const cols = Array.from(document.querySelectorAll('.a4-col'));
      const colIssues = cols.filter((c) => c.scrollHeight > c.clientHeight + 2 || c.scrollWidth > c.clientWidth + 2);
      function isGrayOrBlack(rgb) {
        const m = rgb.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
        if (!m) return true;
        if (m[4] === '0') return true;
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        return Math.abs(r - g) <= 4 && Math.abs(g - b) <= 4;
      }
      const coloredEls = Array.from(document.querySelectorAll('.a4-page *')).filter((el) => {
        const cs = getComputedStyle(el);
        return !isGrayOrBlack(cs.color) || !isGrayOrBlack(cs.backgroundColor) || !isGrayOrBlack(cs.borderTopColor);
      });
      return { colIssuesCount: colIssues.length, coloredElsCount: coloredEls.length };
    })()`) as { colIssuesCount: number; coloredElsCount: number };
    return { checks, layout };
  } finally {
    await browser.close();
  }
}

async function main() {
  fs.mkdirSync(QA_DIR, { recursive: true });
  for (const existing of listProjects()) {
    if (/^Test[1-7]_/.test(existing.title)) {
      deleteProject(existing.id);
    }
  }
  const report: Record<string, unknown> = {};

  console.log('--- 4-COL TEST 1: Four 10-Mark Questions ---');
  const p1 = createProject({ title: 'Test1_Four_10M', templateId: 'compact-4col' });
  p1.entries = [1, 2, 3, 4].map((i) =>
    makeQA(p1.id, i, 10, `TOPIC ${i}`, `Explain principle and working of System ${i}.`, long16MarkAnswer(`System ${i}`))
  );
  const l1 = paginateProject(p1);
  assert.equal(l1.totalPages, 1);
  assert.equal(l1.hiddenEntries.length, 0);
  for (let c = 0; c < 4; c++) {
    assert.equal(l1.pages[0].columns[c].questionGroups.length, 1);
    assert.equal(l1.pages[0].columns[c].questionGroups[0].questionNumber, `Q${c + 1}`);
  }
  const pngT1 = await generateProjectPngs(p1, 300, false);
  fs.copyFileSync(pngT1.pages[0].filePath, path.join(QA_DIR, '03_four_10mark_cols.png'));
  report.test1_four10m = { passed: true, cols: [1, 2, 3, 4].map((c) => l1.pages[0].columns[c - 1].questionGroups[0].questionNumber) };

  console.log('--- 4-COL TEST 2: Four 16-Mark Long Questions ---');
  const p2 = createProject({ title: 'Test2_Four_16M', templateId: 'compact-4col' });
  p2.entries = [1, 2, 3, 4].map((i) =>
    makeQA(
      p2.id,
      i,
      16,
      `ADVANCED DRIVE SYSTEM ${i}`,
      `Explain variable-speed drive ${i} with components, working, and applications.`,
      long16MarkAnswer(`Variable-Speed Drive ${i}`)
    )
  );
  const dom2 = await checkDomZeroOverlapAndMonochrome(p2);
  assert.equal(dom2.layout.totalPages, 1);
  assert.equal(dom2.checks.colIssuesCount, 0, 'Expected zero overflow in 4x16M columns');
  assert.equal(dom2.checks.coloredElsCount, 0, 'Expected strictly monochrome DOM');
  for (let c = 0; c < 4; c++) {
    assert.equal(dom2.layout.pages[0].columns[c].questionGroups.length, 1);
  }
  const pngT2 = await generateProjectPngs(p2, 300, false);
  fs.copyFileSync(pngT2.pages[0].filePath, path.join(QA_DIR, '04_four_16mark_cols.png'));
  report.test2_four16m = { passed: true, colIssues: dom2.checks.colIssuesCount, coloredEls: dom2.checks.coloredElsCount };

  console.log('--- 4-COL TEST 3: Eight 6-Mark Short Questions (Max 2/Column) ---');
  const p3 = createProject({ title: 'Test3_Eight_6M', templateId: 'compact-4col' });
  p3.entries = Array.from({ length: 8 }, (_, idx) =>
    makeQA(
      p3.id,
      idx + 1,
      6,
      `SHORT TOPIC ${idx + 1}`,
      `Explain concise working of Module ${idx + 1}.`,
      shortAnswer(`Module ${idx + 1}`, `Eff_${idx + 1} = P_out / P_in`)
    )
  );
  const dom3 = await checkDomZeroOverlapAndMonochrome(p3);
  assert.equal(dom3.layout.totalPages, 1);
  assert.equal(dom3.layout.hiddenEntries.length, 0, 'All 8 short 6M questions must fit (2 per column)');
  for (let c = 0; c < 4; c++) {
    assert.equal(dom3.layout.pages[0].columns[c].questionGroups.length, 2, `Col ${c + 1} must have 2 short Qs`);
  }
  assert.equal(dom3.checks.colIssuesCount, 0);
  const pngT3 = await generateProjectPngs(p3, 300, false);
  fs.copyFileSync(pngT3.pages[0].filePath, path.join(QA_DIR, '05_eight_6mark_two_per_col.png'));
  report.test3_eight6m = { passed: true, perColumnCounts: dom3.layout.pages[0].columns.map((c) => c.questionGroups.length) };

  console.log('--- 4-COL TEST 4: Mixed Marks (2x16M, 2x10M, 4x6M) ---');
  const p4 = createProject({ title: 'Test4_Mixed_Marks', templateId: 'compact-4col' });
  p4.entries = [
    makeQA(p4.id, 1, 6, 'SHORT A', 'Short 6-mark question A.', shortAnswer('Short A')),
    makeQA(p4.id, 2, 16, 'LONG 16M A', 'Comprehensive 16-mark question A.', long16MarkAnswer('16M A')),
    makeQA(p4.id, 3, 10, 'MED 10M A', 'Detailed 10-mark question A.', long16MarkAnswer('10M A')),
    makeQA(p4.id, 4, 6, 'SHORT B', 'Short 6-mark question B.', shortAnswer('Short B')),
    makeQA(p4.id, 5, 16, 'LONG 16M B', 'Comprehensive 16-mark question B.', long16MarkAnswer('16M B')),
    makeQA(p4.id, 6, 10, 'MED 10M B', 'Detailed 10-mark question B.', long16MarkAnswer('10M B')),
    makeQA(p4.id, 7, 6, 'SHORT C', 'Short 6-mark question C.', shortAnswer('Short C')),
    makeQA(p4.id, 8, 6, 'SHORT D', 'Short 6-mark question D.', shortAnswer('Short D')),
  ];
  // Check strict single page priority (2x16M + 2x10M fill Cols 1-4; 6M stay hidden cleanly rather than breaking 16M/10M isolation)
  const l4Strict = paginateProject(p4);
  assert.deepEqual(
    l4Strict.pages[0].columns.map((c) => c.questionGroups[0].marks),
    [16, 16, 10, 10],
    '16M and 10M questions must receive priority in Columns 1-4'
  );
  assert.equal(l4Strict.hiddenEntries.length, 4);

  // Check multi-page atomic mode packs Page 2 cleanly with the 4 short 6-mark questions
  p4.pageSettings.layoutMode = 'multi-page';
  const l4Multi = paginateProject(p4);
  assert.equal(l4Multi.totalPages, 2);
  assert.equal(l4Multi.hiddenEntries.length, 0);

  // Also test mixed single-page 1x16M + 1x10M + 4x6M fitting all 6 on 1 page!
  const p4CompactMix = {
    ...p4,
    pageSettings: { ...p4.pageSettings, layoutMode: 'strict-single-page' as const },
    entries: [p4.entries[1], p4.entries[2], p4.entries[0], p4.entries[3], p4.entries[6], p4.entries[7]],
  };
  const l4Mix = paginateProject(p4CompactMix);
  assert.equal(l4Mix.hiddenEntries.length, 0);
  assert.equal(l4Mix.pages[0].columns[0].questionGroups.length, 1); // 16M dedicated
  assert.equal(l4Mix.pages[0].columns[1].questionGroups.length, 1); // 10M dedicated
  assert.equal(l4Mix.pages[0].columns[2].questionGroups.length, 2); // two 6M packed
  assert.equal(l4Mix.pages[0].columns[3].questionGroups.length, 2); // two 6M packed
  const pngT4 = await generateProjectPngs(p4CompactMix, 300, false);
  fs.copyFileSync(pngT4.pages[0].filePath, path.join(QA_DIR, '06_mixed_distribution.png'));
  report.test4_mixed = { passed: true, strictPage1Marks: [16, 16, 10, 10], mixColCounts: [1, 1, 2, 2] };

  console.log('--- 4-COL TEST 5: Twelve Questions in Strict Single-Page Mode ---');
  const p5 = createProject({ title: 'Test5_Twelve_Strict', templateId: 'compact-4col' });
  const entries12 = Array.from({ length: 12 }, (_, i) =>
    makeQA(
      p5.id,
      i + 1,
      i < 4 ? 10 : 6,
      `TOPIC ${i + 1}`,
      `Explain technical concept ${i + 1}.`,
      i < 4 ? long16MarkAnswer(`Concept ${i + 1}`) : shortAnswer(`Concept ${i + 1}`)
    )
  );
  updateProject(p5.id, { entries: entries12 });
  const p5Loaded = getProject(p5.id)!;
  const l5 = paginateProject(p5Loaded);
  assert.equal(l5.totalPages, 1);
  assert.equal(l5.displayedEntryIds.length, 4);
  assert.equal(l5.hiddenEntries.length, 8);
  assert.equal(l5.overflowWarnings.length, 0, 'Fitted Q1..Q4 in Test5 must not falsely report Exceeds Column');
  assert.equal(p5Loaded.entries?.length, 12, 'Hidden questions must remain safely saved in SQLite');
  assert.ok(l5.capacitySummary.includes('8 additional questions hidden'));
  report.test5_twelveStrict = {
    passed: true,
    displayed: l5.displayedEntryIds.length,
    hidden: l5.hiddenEntries.length,
    totalSaved: p5Loaded.entries?.length,
    summary: l5.capacitySummary,
  };

  console.log('--- 4-COL TEST 6: Space-Aware AI Loop (Real Chrome DOM Height Measurement) ---');
  const p6 = createProject({ title: 'Test6_SpaceAware', templateId: 'compact-4col', textStyle: { fontSize: 10, headingSize: 10.5 } });
  const verboseDraft = Array.from(
    { length: 14 },
    (_, i) =>
      `${i + 1}. Section ${i + 1}\nIt is important to note that regenerative braking converts kinetic energy into electrical energy when Eb > V and feeds power back into the supply mains cleanly.`
  ).join('\n') + '\nNs = 120f / P\n15. Conclusion\nIn order to conclude, this long conclusion fills unnecessary space.';
  const q6 = makeQA(p6.id, 1, 16, 'REGENERATIVE BRAKING', 'Explain regenerative braking with formula.', verboseDraft);
  p6.entries = [q6];
  const rawMeasure = await measureEntryRenderedHeight(p6, q6);
  assert.equal(rawMeasure.fits, false, 'Initial verbose draft must overflow single column height');

  let attemptWordsSeen: number[] = [];
  const fitRes = await generateSpaceAwareMicroAnswer({
    project: p6,
    entry: q6,
    customGenerator: async (wordBudget) => {
      attemptWordsSeen.push(wordBudget);
      // Simulate Space-Aware shortening when wordBudget shrinks on subsequent pass
      const { compactAnswerToBudget } = await import('../src/lib/ai');
      return compactAnswerToBudget(verboseDraft, wordBudget);
    },
  });
  assert.ok(fitRes.spaceFit?.fits, `Expected Space-Aware loop to fit column: ${JSON.stringify(fitRes.spaceFit)}`);
  assert.ok(fitRes.answerFormatted.includes('Eb > V'), 'Space-Aware shortening must preserve Eb > V formula');
  assert.ok(fitRes.answerFormatted.includes('Ns = 120f / P'), 'Space-Aware shortening must preserve Ns = 120f / P');
  report.test6_spaceAware = {
    passed: true,
    rawOverflowPx: rawMeasure.overflowPx,
    finalMeasuredPx: fitRes.spaceFit?.measuredHeightPx,
    columnHeightPx: fitRes.spaceFit?.columnHeightPx,
    iterations: fitRes.spaceFit?.iterations,
    attemptWordsSeen,
  };

  console.log('--- 4-COL TEST 7: Very Long Heading Wrapping & Zero Horizontal Overflow ---');
  const p7 = createProject({ title: 'Test7_VeryLongHeading', templateId: 'compact-4col' });
  p7.entries = [
    makeQA(
      p7.id,
      1,
      16,
      'MICROPROCESSOR_ELECTROMECHANICAL_SYNCHRONOUS_CONVERTER_ARCHITECTURE_AND_LOAD_COMMUTATED_INVERTER_SYSTEMS',
      'Explain comprehensive microprocessor-controlled electromechanical load-commutated thyristor inverter synchronization architecture in detail.',
      shortAnswer('Long Heading System', 'Pmax = 16/27 × (1/2 × ρ × A × V³)')
    ),
  ];
  const dom7 = await checkDomZeroOverlapAndMonochrome(p7);
  assert.equal(dom7.checks.colIssuesCount, 0, 'Very long heading must wrap cleanly without horizontal or vertical overflow');
  report.test7_longHeading = { passed: true, colIssues: dom7.checks.colIssuesCount };

  console.log('--- 4-COL TEST 8: Font Sizes 7, 8, 9, 10, 11, 12, 13 pt ---');
  const fontCheck: Record<string, { pages: number; colIssues: number }> = {};
  for (const sz of [7, 8, 9, 10, 11, 12, 13]) {
    const pFont: Project = {
      ...p3,
      pageSettings: { ...p3.pageSettings, layoutMode: 'multi-page' },
      textStyle: { ...p3.textStyle, fontSize: sz, headingSize: sz + 0.5 },
    };
    const domF = await checkDomZeroOverlapAndMonochrome(pFont);
    assert.equal(domF.checks.colIssuesCount, 0, `Column overflow at ${sz}pt`);
    fontCheck[`pt_${sz}`] = { pages: domF.layout.totalPages, colIssues: domF.checks.colIssuesCount };
  }
  report.test8_fonts = { passed: true, fontCheck };

  console.log('--- 4-COL TEST 9: Black-and-White Export (Vector PDF + 300/600 DPI PNG Pixel Audit) ---');
  const pdfBw = await generateProjectPdf(p2);
  assert.ok(Math.abs(pdfBw.inspection.pages[0].widthPt - 595.28) < 1.5);
  assert.ok(Math.abs(pdfBw.inspection.pages[0].heightPt - 841.89) < 1.5);
  assert.ok(pdfBw.inspection.pages[0].isSearchableText);
  assert.ok(pdfBw.inspection.uniqueFonts.length > 0);

  const pngBw300 = await generateProjectPngs(p2, 300, true);
  const pngBw600 = await generateProjectPngs(p2, 600, false);

  // Verify every single pixel in the 300 DPI PNG is strictly monochrome (R == G == B)
  const monoCheck = execFileSync(PYTHON_BIN, [
    '-c',
    `
from PIL import Image
import pymupdf
img = Image.open(${JSON.stringify(pngBw300.pages[0].filePath)}).convert("RGB")
px = img.getdata()
non_mono = sum(1 for r, g, b in px if max(abs(r-g), abs(g-b), abs(r-b)) > 3)
print(f"non_mono={non_mono}")
assert non_mono == 0, f"Found {non_mono} colored pixels in B&W export!"
    `,
  ])
    .toString('utf8')
    .trim();

  fs.copyFileSync(pdfBw.filePath, path.join(QA_DIR, '08_bw_exported.pdf'));
  execFileSync(PYTHON_BIN, [
    '-c',
    `
import pymupdf
from PIL import Image
doc = pymupdf.open(${JSON.stringify(pdfBw.filePath)})
doc[0].get_pixmap(dpi=150).save(${JSON.stringify(path.join(QA_DIR, '08_bw_exported_pdf.png'))})
img600 = Image.open(${JSON.stringify(pngBw600.pages[0].filePath)})
img600.crop((140, 140, 1540, 1240)).save(${JSON.stringify(path.join(QA_DIR, '10_bw_600dpi_zoomed.png'))})
    `,
  ]);
  fs.copyFileSync(pngBw300.pages[0].filePath, path.join(QA_DIR, '09_bw_300dpi_png.png'));

  report.test9_bwExport = {
    passed: true,
    pdfPages: pdfBw.pageCount,
    fonts: pdfBw.inspection.uniqueFonts,
    png300Px: `${pngBw300.pages[0].widthPx}x${pngBw300.pages[0].heightPx}`,
    png600Px: `${pngBw600.pages[0].widthPx}x${pngBw600.pages[0].heightPx}`,
    pixelAudit: monoCheck,
  };

  console.log('--- 4-COL TEST 10: SQLite Persistence of 4-Col Settings & Hidden Questions ---');
  const savedStrict = getProject(p5.id)!;
  assert.equal(savedStrict.pageSettings.columns, 4);
  assert.equal(savedStrict.pageSettings.layoutMode, 'strict-single-page');
  assert.equal(savedStrict.pageSettings.printMonochrome, true);
  assert.equal(savedStrict.entries?.length, 12);
  const reloadedLayout = paginateProject(savedStrict);
  assert.equal(reloadedLayout.hiddenEntries.length, 8);
  report.test10_persistence = {
    passed: true,
    reloadedColumns: savedStrict.pageSettings.columns,
    reloadedLayoutMode: savedStrict.pageSettings.layoutMode,
    reloadedEntries: savedStrict.entries?.length,
    reloadedHidden: reloadedLayout.hiddenEntries.length,
  };

  // Clean up test projects created during this run except p5 so UI QA can screenshot hidden overflow!
  deleteProject(p1.id);
  deleteProject(p2.id);
  deleteProject(p3.id);
  deleteProject(p4.id);
  deleteProject(p6.id);
  deleteProject(p7.id);

  fs.writeFileSync(path.join(QA_DIR, 'four_col_test_report.json'), JSON.stringify(report, null, 2));
  console.log('\n=== ALL 10 FOUR-COLUMN ENGINE TESTS PASSED ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('4-COL TEST FAILED:', err);
  process.exit(1);
});
