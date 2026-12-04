import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { listTemplates, saveCustomTemplate } from '@/lib/db';

const createTplSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(300).optional(),
  pageSettings: z.record(z.string(), z.any()),
  textStyle: z.record(z.string(), z.any()),
});

export async function GET() {
  return NextResponse.json({ templates: listTemplates() });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createTplSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid template data' }, { status: 400 });
    }
    const tpl = saveCustomTemplate(parsed.data);
    return NextResponse.json({ template: tpl }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save template' },
      { status: 500 }
    );
  }
}
