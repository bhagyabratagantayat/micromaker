import { NextRequest, NextResponse } from 'next/server';
import { DEFAULT_APP_SETTINGS } from '@/lib/defaults';
import { getAppSettings, saveAppSettings, saveServerAISecrets } from '@/lib/db';

export async function GET() {
  const settings = getAppSettings();
  return NextResponse.json({ settings });
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.restoreDefaults) {
      const reset = saveAppSettings(DEFAULT_APP_SETTINGS);
      return NextResponse.json({ settings: reset });
    }
    const { aiSecrets, ...settingsPatch } = body;
    if (aiSecrets && typeof aiSecrets === 'object') {
      saveServerAISecrets(aiSecrets);
    }
    const updated = saveAppSettings(settingsPatch);
    return NextResponse.json({ settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update settings' },
      { status: 500 }
    );
  }
}
