import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateAnswerFromQuestion, generateSpaceAwareMicroAnswer } from '@/lib/ai';
import { getProject } from '@/lib/db';
import { checkRateLimit } from '@/lib/security';

const schema = z.object({
  questionText: z.string().min(3),
  marks: z.number().int().min(1).max(100).default(8),
  subject: z.string().optional(),
  includeDiagramSuggestion: z.boolean().optional(),
  projectId: z.string().optional(),
  entryId: z.string().optional(),
  spaceAware: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`ai-gen:${ip}`, 30, 60_000)) {
    return NextResponse.json({ error: 'AI rate limit exceeded.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }

    if (parsed.data.spaceAware && parsed.data.projectId && parsed.data.entryId) {
      const project = getProject(parsed.data.projectId);
      const entry = project?.entries?.find((e) => e.id === parsed.data.entryId);
      if (project && entry) {
        const result = await generateSpaceAwareMicroAnswer({
          project,
          entry: { ...entry, questionText: parsed.data.questionText, marks: parsed.data.marks },
        });
        return NextResponse.json(result);
      }
    }

    const result = await generateAnswerFromQuestion(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI generation failed';
    const isConfigErr = /api key|not configured|ollama is not reachable|econnrefused/i.test(msg);
    return NextResponse.json(
      { error: msg, code: isConfigErr ? 'AI_KEY_REQUIRED' : 'AI_ERROR' },
      { status: isConfigErr ? 422 : 500 }
    );
  }
}
