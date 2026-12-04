import { NextRequest, NextResponse } from 'next/server';
import { testAIConfiguration } from '@/lib/ai';
import { checkRateLimit } from '@/lib/security';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`ai-test:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }
  try {
    const result = await testAIConfiguration();
    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'AI connection test failed' },
      { status: 500 }
    );
  }
}
