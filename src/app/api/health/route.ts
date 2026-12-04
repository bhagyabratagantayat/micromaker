import { NextResponse } from 'next/server';
import { getDb, getAppSettings } from '@/lib/db';

export async function GET() {
  try {
    const db = getDb();
    db.prepare('SELECT 1').get();
    const settings = getAppSettings();
    return NextResponse.json({
      status: 'ok',
      database: 'sqlite',
      aiConfigured: settings.aiApiKeyConfigured,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', error: err instanceof Error ? err.message : 'Health check failed' },
      { status: 500 }
    );
  }
}
