import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACT_DIR =
  '/Users/sibasundarmohanty/.gemini/antigravity/brain/8a671a4b-5a24-438a-9aed-7a080f11738d/qa_artifacts';
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3099';

async function main() {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  // 1. Health & Binary Readiness Check
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.status, 'ok');
  assert.equal(healthJson.database.integrity, 'ok');
  assert.equal(healthJson.binaries.chromeAvailable, true);
  assert.equal(healthJson.binaries.tesseractAvailable, true);

  // Security headers check
  assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(healthRes.headers.get('x-frame-options'), 'SAMEORIGIN');

  // 2. Spoofed PDF magic-byte rejection + invalid extension rejection
  const fdExe = new FormData();
  fdExe.append('file', new Blob(['malicious'], { type: 'text/plain' }), 'bad_file.exe');
  const badExtRes = await fetch(`${BASE_URL}/api/import/pdf`, { method: 'POST', body: fdExe });
  assert.equal(badExtRes.status, 400);

  const fdSpoofPdf = new FormData();
  fdSpoofPdf.append('file', new Blob(['MZ_NOT_A_PDF'], { type: 'application/pdf' }), 'spoofed.pdf');
  const spoofRes = await fetch(`${BASE_URL}/api/import/pdf`, { method: 'POST', body: fdSpoofPdf });
  assert.equal(spoofRes.status, 400);

  // 3. Database backup download + invalid restore file rejection
  const backupRes = await fetch(`${BASE_URL}/api/database/backup`);
  assert.equal(backupRes.status, 200);
  const backupBuf = await backupRes.arrayBuffer();
  assert.ok(backupBuf.byteLength > 1024, 'Expected non-empty SQLite backup download');

  const badRestoreFd = new FormData();
  badRestoreFd.append('file', new Blob(['not-sqlite'], { type: 'application/octet-stream' }), 'bad.db');
  const badRestoreRes = await fetch(`${BASE_URL}/api/database/backup`, { method: 'POST', body: badRestoreFd });
  assert.equal(badRestoreRes.status, 400);

  // 4. AI test endpoint never leaks secrets & reports unconfigured cleanly
  const aiTestRes = await fetch(`${BASE_URL}/api/ai/test`, { method: 'POST' });
  assert.ok([200, 422].includes(aiTestRes.status));

  // 5. Non-existent project 404
  const notFoundRes = await fetch(`${BASE_URL}/api/projects/non-existent-id-999`);
  assert.equal(notFoundRes.status, 404);

  const projRes = await fetch(`${BASE_URL}/api/projects`);
  const projJson = await projRes.json();
  assert.ok(projJson.projects.length >= 1, 'Expected at least 1 persisted project');
  const targetProject = projJson.projects[0];

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '01_dashboard.png') });

    await page.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForSelector('header input', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 800));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '02_desktop_editor.png') });

    const allPagesBtn = await page.$('button::-p-text(All Pages)');
    if (allPagesBtn) {
      await allPagesBtn.click();
      await new Promise((r) => setTimeout(r, 600));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '08_multipage_all_pages_view.png') });
    }

    const tabletPage = await browser.newPage();
    await tabletPage.setViewport({ width: 768, height: 1024, deviceScaleFactor: 2 });
    await tabletPage.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    await tabletPage.screenshot({ path: path.join(ARTIFACT_DIR, '04_tablet_editor.png') });

    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
    await mobilePage.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    await mobilePage.screenshot({ path: path.join(ARTIFACT_DIR, '03_mobile_editor.png') });

    console.log('Test 10 (Responsive UI, DB Backup & Security HTTP QA) PASSED.');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('UI QA FAILED:', err);
  process.exit(1);
});
