import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { combineMultipleAnswers } from '@/lib/ai';
import { checkRateLimit } from '@/lib/security';

const schema = z.object({
  questionText: z.string().min(2),
  answers: z.array(z.string()).min(2).max(10),
  marks: z.number().int().min(1).max(100).default(8),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`ai-comb:${ip}`, 30, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Provide at least 2 answers' }, { status: 400 });
    }
    const result = await combineMultipleAnswers(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to combine answers' },
      { status: 400 }
    );
  }
}
