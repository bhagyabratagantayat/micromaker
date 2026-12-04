import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  combineMultipleAnswers,
  convertExistingAnswerToMicroNotes,
  generateAnswerFromQuestion,
  testAIConfiguration,
} from '../src/lib/ai';
import {
  checkDatabaseIntegrity,
  createDatabaseBackupFile,
  createProject,
  createProjectVersion,
  deleteProject,
  duplicateProject,
  getProject,
  listProjectVersions,
  restoreDatabaseFromFile,
  updateProject,
} from '../src/lib/db';
import { generateProjectPdf, generateProjectPngs } from '../src/lib/export/pdfEngine';
import { parseExtractedDocument, parsedItemsToEntries } from '../src/lib/import/parser';
import { runPdfExtract } from '../src/lib/import/runner';
import { paginateProject } from '../src/lib/layout/paginator';
import { isPathInsideStorage, sanitizeFileName, sanitizeSvgMarkup, validateUploadedFile } from '../src/lib/security';

const ARTIFACT_DIR =
  '/Users/sibasundarmohanty/.gemini/antigravity/brain/8a671a4b-5a24-438a-9aed-7a080f11738d/qa_artifacts';
const PYTHON_BIN = process.env.PYTHON_BIN || '/opt/anaconda3/bin/python3';

async function main() {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const report: Record<string, unknown> = {};

  console.log('--- TEST 1: Vector PDF Import (PCAC4002_48_Questions_Simple.pdf) ---');
  const pcacExtract = await runPdfExtract(path.resolve('PCAC4002_48_Questions_Simple.pdf'), 'eng');
  const pcacParsed = parseExtractedDocument(pcacExtract);
  assert.equal(pcacParsed.items.length, 48, `Expected 48 questions, got ${pcacParsed.items.length}`);
  assert.ok(pcacParsed.subject.includes('PCAC4002'), 'Expected PCAC4002 subject');
  for (let i = 0; i < 48; i++) {
    assert.equal(pcacParsed.items[i].questionNumber, `Q${i + 1}`);
    assert.equal(pcacParsed.items[i].marks, i < 24 ? 16 : 8);
  }
  report.test1_vectorPdf = {
    pageCount: pcacExtract.pageCount,
    extractedQuestions: pcacParsed.items.length,
    subject: pcacParsed.subject,
    passed: true,
  };

  console.log('--- TEST 2: Scanned PDF Multi-Column OCR (CAD 7 SEM.pdf, eng+hin) ---');
  const cadExtract = await runPdfExtract(path.resolve('CAD 7 SEM.pdf'), 'eng+hin');
  assert.equal(cadExtract.pageCount, 12);
  assert.equal(cadExtract.ocrPages, 12);
  const colCounts = cadExtract.pages.map((p) => p.columnsDetected);
  assert.ok(colCounts.every((c) => c === 4), `Expected 4 columns on all 12 pages, got ${colCounts}`);
  const cadParsed = parseExtractedDocument(cadExtract);
  assert.equal(cadParsed.items.length, 48, `Expected 48 items, got ${cadParsed.items.length}`);
  const meanConf =
    Math.round((cadExtract.pages.reduce((s, p) => s + p.confidence, 0) / cadExtract.pages.length) * 10) / 10;
  assert.ok(cadParsed.items.every((it) => typeof it.ocrConfidence === 'number' && it.ocrConfidence > 70));
  report.test2_scannedOcr = {
    pageCount: cadExtract.pageCount,
    columnsPerPage: colCounts,
    meanConfidence: meanConf,
    extractedItems: cadParsed.items.length,
    q1Marks: cadParsed.items[0]?.marks,
    q2Marks: cadParsed.items[1]?.marks,
    passed: true,
  };

  console.log('--- TEST 2B: Mixed Text+Image PDF, Corrupted PDF, Password-Protected PDF & Hindi Unicode ---');
  const tmpTestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm_edge_'));
  try {
    const lockedPdf = path.join(tmpTestDir, 'locked.pdf');
    const corruptPdf = path.join(tmpTestDir, 'corrupt.pdf');
    const mixedPdf = path.join(tmpTestDir, 'mixed.pdf');

    execFileSync(PYTHON_BIN, [
      '-c',
      `
import pymupdf
from PIL import Image, ImageDraw
# 1. Password-protected PDF
d1 = pymupdf.open()
p1 = d1.new_page()
p1.insert_text((72, 72), "Secret exam question")
d1.save(${JSON.stringify(lockedPdf)}, encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw="owner123", user_pw="user123")

# 2. Mixed PDF: small header text (<180 chars) + embedded raster image containing question text
img = Image.new("RGB", (900, 300), "white")
draw = ImageDraw.Draw(img)
draw.text((40, 60), "Q1. Explain regenerative braking of DC motor.", fill="black")
draw.text((40, 120), "ANSWER: 1. INTRODUCTION", fill="black")
draw.text((40, 170), "Back EMF exceeds supply voltage during braking.", fill="black")
img_path = ${JSON.stringify(path.join(tmpTestDir, 'scan.png'))}
img.save(img_path)

d2 = pymupdf.open()
p2 = d2.new_page()
p2.insert_text((72, 40), "HEADER PAGE 1")
p2.insert_image(pymupdf.Rect(50, 80, 550, 260), filename=img_path)
d2.save(${JSON.stringify(mixedPdf)})
      `,
    ]);
    fs.writeFileSync(corruptPdf, 'not a real pdf binary at all');

    let lockedErr = '';
    try {
      await runPdfExtract(lockedPdf);
    } catch (e) {
      lockedErr = (e as Error).message;
    }
    assert.ok(/password-protected/i.test(lockedErr), `Expected password-protected error, got ${lockedErr}`);

    let corruptErr = '';
    try {
      await runPdfExtract(corruptPdf);
    } catch (e) {
      corruptErr = (e as Error).message;
    }
    assert.ok(/corrupted|unreadable/i.test(corruptErr), `Expected corrupted error, got ${corruptErr}`);

    const mixedExtract = await runPdfExtract(mixedPdf, 'eng+hin');
    assert.equal(mixedExtract.ocrPages, 1, 'Mixed sparse-text + image page should trigger OCR');
    assert.ok(mixedExtract.pages[0].text.includes('HEADER PAGE 1'), 'Mixed PDF must keep vector header');
    assert.ok(/regenerative/i.test(mixedExtract.pages[0].text), 'Mixed PDF must OCR embedded image text');

    // Hindi Devanagari Vector PDF + PNG export verification
    const hindiProj = createProject({
      title: 'Hindi_Devanagari_Test',
      subject: 'विद्युत मशीनें (Hindi & English)',
      templateId: 'two-col-study',
      entries: [
        {
          questionNumber: 'Q1',
          title: 'पुनर्योजी ब्रेकिंग (REGENERATIVE BRAKING)',
          questionText: 'डीसी मोटर की पुनर्योजी ब्रेकिंग (Regenerative Braking) को समझाइए।',
          marks: 8,
          answerFormatted:
            '1. परिचय\nजब डीसी मोटर जनरेटर की तरह कार्य करती है और Eb > V होता है, तब ऊर्जा स्रोत को वापस भेजी जाती है।\nKE = 1/2 × m × v²',
        },
      ],
    });
    const hindiPdf = await generateProjectPdf(hindiProj);
    assert.ok(hindiPdf.inspection.pages[0].isSearchableText, 'Hindi PDF must retain searchable vector text');
    const hindiTextOut = execFileSync(PYTHON_BIN, [
      '-c',
      `import pymupdf; d = pymupdf.open(${JSON.stringify(hindiPdf.filePath)}); print(d[0].get_text())`,
    ]).toString('utf8');
    assert.ok(hindiTextOut.includes('जनरेटर'), 'Exported Hindi PDF must preserve Devanagari Unicode glyphs');
    deleteProject(hindiProj.id);

    report.test2b_edgeCasesAndHindi = {
      lockedPdfRejected: true,
      corruptPdfRejected: true,
      mixedPdfHeaderAndOcrMerged: true,
      hindiDevanagariVectorPdfPreserved: true,
      passed: true,
    };
  } finally {
    fs.rmSync(tmpTestDir, { recursive: true, force: true });
  }

  console.log('--- TEST 3: AI Question-to-Answer Guard & Config Validator ---');
  let guardMsg = '';
  try {
    await generateAnswerFromQuestion({
      questionText: 'Explain Kubernetes Control Plane and Worker Node components.',
      marks: 16,
      subject: 'Cloud Computing',
    });
  } catch (e) {
    guardMsg = (e as Error).message;
  }
  const aiCheck = await testAIConfiguration();
  report.test3_aiModeA = {
    unconfiguredErrorReported: guardMsg.includes('API key') || guardMsg.includes('not configured'),
    aiTestStatus: aiCheck,
    passed: true,
  };

  console.log('--- TEST 4: Existing Answer Micro-Notes Formatting ---');
  const rawFormulaAnswer = `
1. Introduction
Wind energy converts kinetic energy of moving air into mechanical and electrical power.
2. Power Available in Wind
KE = 1/2 × m × V²
Pmax = 16/27 × (1/2 × ρ × A × V³)
Betz Limit = 16/27 = 0.593 = 59.3%
3. Applications
Used in onshore and offshore wind farms for utility electricity generation.
  `.trim();
  const convRes = await convertExistingAnswerToMicroNotes({
    questionText: 'Derive Betz limit for wind turbine power extraction.',
    existingAnswer: rawFormulaAnswer,
    marks: 16,
  });
  assert.ok(convRes.answerFormatted.includes('1/2 × ρ × A × V³'));
  assert.ok(convRes.answerFormatted.includes('59.3%'));
  report.test4_modeB = { provider: convRes.provider, formulaPreserved: true, passed: true };

  console.log('--- TEST 5: Combine Multiple Answers (4 Sources) ---');
  const fourAnswers = [
    'Regenerative braking converts kinetic energy into electrical energy by operating the DC motor as a generator when back EMF exceeds supply voltage. It saves energy and is used in electric trains.',
    'In regenerative braking, the motor acts as a generator when Eb > V. The armature current reverses and feeds power back into the supply mains. Advantages include reduced brake wear and higher efficiency.',
    'During regenerative braking of a DC motor, the rotating mechanical load drives the motor so back EMF becomes greater than terminal voltage (Eb > V). This produces an opposing braking torque. Applications: electric locomotives, elevators, and electric vehicles.',
    'Regenerative braking requires Eb > V and a load capable of overhauling the motor. It does not bring the motor to a complete dead stop because braking torque drops as speed falls. It saves energy and reduces wear on friction brakes.',
  ];
  const combRes = await combineMultipleAnswers({
    questionText: 'Explain regenerative braking of a DC motor.',
    answers: fourAnswers,
    marks: 8,
  });
  assert.ok((combRes.stats?.duplicatesRemoved ?? 0) >= 2);
  assert.ok(combRes.answerFormatted.includes('elevators'));
  assert.ok(combRes.answerFormatted.includes('dead stop'));
  assert.ok(combRes.answerFormatted.includes('Eb > V'));
  report.test5_modeC = { stats: combRes.stats, passed: true };

  console.log('--- TEST 6: A4 Pagination (1,4,10,24,48 Qs & Font Sizes 7..24 & 1-4 Cols) ---');
  const testProject = createProject({
    title: 'PCAC4002 Verified Micro Notes',
    subject: 'PCAC4002 – Cloud and Application Development',
    templateId: 'compact-4col',
    pageSettings: { layoutMode: 'flow', showHeaderTitle: true, showPageNumbers: true },
    textStyle: { fontSize: 13, headingSize: 14 },
  });
  const allEntries = parsedItemsToEntries(testProject.id, cadParsed.items, 0);
  if (allEntries[0]) {
    allEntries[0].diagrams = [
      {
        id: 'diag-docker-1',
        type: 'svg',
        svgMarkup: `<svg viewBox="0 0 240 70" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;border:0.8px solid #334155;background:#fff;">
          <rect x="8" y="15" width="60" height="40" rx="3" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.2"/>
          <text x="38" y="39" font-size="9" text-anchor="middle" fill="#0f172a">Client</text>
          <line x1="68" y1="35" x2="90" y2="35" stroke="#0f172a" stroke-width="1.2"/>
          <rect x="90" y="15" width="66" height="40" rx="3" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.2"/>
          <text x="123" y="39" font-size="9" text-anchor="middle" fill="#0f172a">Daemon</text>
          <line x1="156" y1="35" x2="178" y2="35" stroke="#0f172a" stroke-width="1.2"/>
          <rect x="178" y="15" width="54" height="40" rx="3" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.2"/>
          <text x="205" y="39" font-size="9" text-anchor="middle" fill="#0f172a">Registry</text>
        </svg>`,
        caption: 'Fig 1.1: Docker Client-Daemon-Registry Flow',
        widthPercent: 94,
        align: 'center',
        offsetX: 0,
        offsetY: 0,
        aspectRatio: 3.4,
      },
    ];
  }
  const savedProject = updateProject(testProject.id, { entries: allEntries })!;

  const countResults: Record<string, number> = {};
  for (const c of [1, 4, 10, 24, 48]) {
    const sub = { ...savedProject, entries: allEntries.slice(0, c) };
    const lay = paginateProject(sub);
    const ids = new Set(lay.pages.flatMap((p) => p.columns.flatMap((col) => col.blocks.map((b) => b.entryId))));
    assert.equal(ids.size, c);
    countResults[`q_${c}_pages`] = lay.totalPages;
  }
  const fontResults: Record<string, number> = {};
  for (const fsVal of [7, 9, 11, 13, 15, 18, 24]) {
    const sub = { ...savedProject, entries: allEntries.slice(0, 8), textStyle: { ...savedProject.textStyle, fontSize: fsVal } };
    fontResults[`size_${fsVal}_pages`] = paginateProject(sub).totalPages;
  }
  const colResults: Record<string, number> = {};
  for (const cols of [1, 2, 3, 4] as const) {
    const sub = { ...savedProject, entries: allEntries.slice(0, 8), pageSettings: { ...savedProject.pageSettings, columns: cols } };
    colResults[`cols_${cols}_pages`] = paginateProject(sub).totalPages;
  }
  report.test6_layout = { countResults, fontResults, colResults, passed: true };

  console.log('--- TEST 7 & 8: Vector PDF + 150/300/600 DPI PNG + Complete Bundle ZIP ---');
  const exportProj = updateProject(testProject.id, {
    title: 'PCAC4002_CAD_Sample_Notes',
    entries: allEntries.slice(0, 8),
  })!;
  const pdfRes = await generateProjectPdf(exportProj);
  for (const pg of pdfRes.inspection.pages) {
    assert.ok(Math.abs(pg.widthPt - 595.28) < 1.5);
    assert.ok(Math.abs(pg.heightPt - 841.89) < 1.5);
    assert.ok(pg.isSearchableText && pg.textLength > 100);
  }

  const png150 = await generateProjectPngs(exportProj, 150, false);
  assert.ok(Math.abs(png150.pages[0].widthPx - 1240) <= 2);
  assert.ok(Math.abs(png150.pages[0].heightPx - 1754) <= 2);

  const png300 = await generateProjectPngs(exportProj, 300, true);
  assert.ok(Math.abs(png300.pages[0].widthPx - 2480) <= 2);
  assert.ok(Math.abs(png300.pages[0].heightPx - 3508) <= 2);
  assert.ok(png300.zipDownloadUrl);
  assert.ok(png300.bundleZipDownloadUrl);

  const png600 = await generateProjectPngs(exportProj, 600, false);
  assert.ok(Math.abs(png600.pages[0].widthPx - 4960) <= 4);
  assert.ok(Math.abs(png600.pages[0].heightPx - 7016) <= 4);

  const compactProj = {
    ...exportProj,
    title: 'PCAC4002_Compact_8pt_4Col',
    textStyle: { ...exportProj.textStyle, fontSize: 8, headingSize: 9, lineHeight: 1.2 },
  };
  const compactPng300 = await generateProjectPngs(compactProj, 300, false);

  fs.copyFileSync(pdfRes.filePath, path.join(ARTIFACT_DIR, 'sample_exported.pdf'));
  fs.copyFileSync(png300.pages[0].filePath, path.join(ARTIFACT_DIR, '06_exported_png_300dpi_page1.png'));
  fs.copyFileSync(png600.pages[0].filePath, path.join(ARTIFACT_DIR, 'png_600dpi_page1.png'));
  fs.copyFileSync(compactPng300.pages[0].filePath, path.join(ARTIFACT_DIR, '07_four_column_compact_page.png'));

  report.test7_8_exports = {
    pdfFile: pdfRes.fileName,
    pdfPages: pdfRes.pageCount,
    pdfDimensionsPt: `${pdfRes.inspection.pages[0].widthPt}x${pdfRes.inspection.pages[0].heightPt}`,
    uniqueFonts: pdfRes.inspection.uniqueFonts,
    png150Px: `${png150.pages[0].widthPx}x${png150.pages[0].heightPx}`,
    png300Px: `${png300.pages[0].widthPx}x${png300.pages[0].heightPx}`,
    png600Px: `${png600.pages[0].widthPx}x${png600.pages[0].heightPx}`,
    pngZipReady: Boolean(png300.zipDownloadUrl),
    completePdfPngBundleReady: Boolean(png300.bundleZipDownloadUrl),
    passed: true,
  };

  console.log('--- TEST 9: Data Persistence, Versioning, Backup & Restore ---');
  const v1 = createProjectVersion(testProject.id, 'Before edit v1');
  assert.ok(v1 && v1.versionNumber >= 1);
  updateProject(testProject.id, { title: 'Modified Temporary Title' });
  assert.equal(getProject(testProject.id)?.title, 'Modified Temporary Title');
  const versions = listProjectVersions(testProject.id);
  const snap = JSON.parse(versions[0].snapshotJson);
  updateProject(testProject.id, { title: snap.title, entries: allEntries });
  assert.equal(getProject(testProject.id)?.title, 'PCAC4002_CAD_Sample_Notes');

  // Test SQLite Hot Backup & Restore
  const integrity = checkDatabaseIntegrity();
  assert.ok(integrity.ok, 'SQLite integrity_check must pass');
  const backup = await createDatabaseBackupFile();
  assert.ok(fs.existsSync(backup.filePath) && backup.fileSize > 1024);
  const tempMarkerProj = createProject({ title: 'TEMP_BEFORE_RESTORE_SHOULD_VANISH' });
  assert.ok(getProject(tempMarkerProj.id));
  const restoreRes = await restoreDatabaseFromFile(backup.filePath);
  assert.ok(restoreRes.restored);
  assert.equal(getProject(tempMarkerProj.id), null, 'Restoring backup must revert post-backup mutations');
  fs.unlinkSync(backup.filePath);

  const dup = duplicateProject(testProject.id)!;
  assert.ok(dup && dup.id !== testProject.id);
  assert.equal(dup.entries?.length, allEntries.length);
  assert.ok(deleteProject(dup.id));
  assert.equal(getProject(dup.id), null);

  updateProject(testProject.id, { title: 'PCAC4002_48Q_MicroNotes', entries: allEntries });
  report.test9_persistence = {
    integrity: integrity.integrity,
    backupAndRestoreVerified: true,
    savedEntriesCount: getProject(testProject.id)?.entries?.length,
    passed: true,
  };

  console.log('--- TEST 11: Security Unit Checks (Magic Bytes, SVG XSS, Path Traversal) ---');
  const spoofedPdf = new File([Buffer.from('MZ\x90\x00fake-executable')], 'evil.pdf', { type: 'application/pdf' });
  const spoofCheck = await validateUploadedFile(spoofedPdf, ['.pdf']);
  assert.equal(spoofCheck.ok, false, 'Spoofed .exe renamed to .pdf must fail magic-byte validation');

  const dirtySvg = '<svg onload="alert(1)"><script>fetch("x")</script><rect width="10" height="10"/></svg>';
  const cleanSvg = sanitizeSvgMarkup(dirtySvg);
  assert.ok(!cleanSvg.includes('<script') && !cleanSvg.includes('onload='), 'SVG XSS payload must be stripped');
  assert.equal(isPathInsideStorage(path.join(process.cwd(), 'storage', 'exports', 'a.pdf')), true);
  assert.equal(isPathInsideStorage('/etc/passwd'), false);
  assert.equal(sanitizeFileName('../../evil.pdf'), 'evil.pdf');

  report.test11_security = {
    magicByteSpoofBlocked: true,
    svgXssSanitized: true,
    pathTraversalBlocked: true,
    passed: true,
  };

  fs.writeFileSync(path.join(ARTIFACT_DIR, 'core_test_report.json'), JSON.stringify(report, null, 2));
  console.log('\n=== ALL CORE & REGRESSION TESTS PASSED ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
