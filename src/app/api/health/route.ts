import fs from 'node:fs';
import { NextResponse } from 'next/server';
import { checkDatabaseIntegrity, getAppSettings } from '@/lib/db';

const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TESSERACT_BIN = process.env.TESSERACT_BIN || '/opt/anaconda3/bin/tesseract';

export async function GET() {
  try {
    const dbCheck = checkDatabaseIntegrity();
    const settings = getAppSettings();
    return NextResponse.json(
      {
        status: dbCheck.ok ? 'ok' : 'degraded',
        version: '1.0.0',
        database: {
          type: process.env.DB_TYPE || 'sqlite',
          integrity: dbCheck.integrity,
          projectsCount: dbCheck.projectsCount,
          entriesCount: dbCheck.entriesCount,
          exportsCount: dbCheck.exportsCount,
        },
        aiConfigured: settings.aiApiKeyConfigured,
        binaries: {
          chromeAvailable: fs.existsSync(CHROME_PATH),
          tesseractAvailable: fs.existsSync(TESSERACT_BIN),
        },
        timestamp: new Date().toISOString(),
      },
      { status: dbCheck.ok ? 200 : 503 }
    );
  } catch (err) {
    return NextResponse.json(
      { status: 'error', error: err instanceof Error ? err.message : 'Health check failed' },
      { status: 500 }
    );
  }
}
