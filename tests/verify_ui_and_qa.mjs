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

  // Security & Input Validation Checks
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);

  const fd = new FormData();
  fd.append('file', new Blob(['malicious'], { type: 'text/plain' }), 'bad_file.exe');
  const badUploadRes = await fetch(`${BASE_URL}/api/import/pdf`, { method: 'POST', body: fd });
  assert.equal(badUploadRes.status, 400, 'Expected 400 for unsupported .exe upload');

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
    // 1. Dashboard (Desktop 1440x900)
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
    await page.goto(BASE_URL, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '01_dashboard.png') });

    // 2. Desktop Editor (1440x900) + Text Customization Panel
    await page.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.waitForSelector('header input', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 800));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, '02_desktop_editor.png') });

    // 8. Multi-page "All Pages" view in Editor
    const allPagesBtn = await page.$('button::-p-text(All Pages)');
    if (allPagesBtn) {
      await allPagesBtn.click();
      await new Promise((r) => setTimeout(r, 600));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '08_multipage_all_pages_view.png') });
    }

    // 4. Tablet Viewport (768x1024)
    const tabletPage = await browser.newPage();
    await tabletPage.setViewport({ width: 768, height: 1024, deviceScaleFactor: 2 });
    await tabletPage.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    await tabletPage.screenshot({ path: path.join(ARTIFACT_DIR, '04_tablet_editor.png') });

    // 3. Mobile Viewport (390x844)
    const mobilePage = await browser.newPage();
    await mobilePage.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
    await mobilePage.goto(`${BASE_URL}/editor/${targetProject.id}`, { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    await mobilePage.screenshot({ path: path.join(ARTIFACT_DIR, '03_mobile_editor.png') });

    console.log('Test 10 (Responsive UI & Security QA) PASSED. Screenshots saved to', ARTIFACT_DIR);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('UI QA FAILED:', err);
  process.exit(1);
});
