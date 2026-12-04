import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createProject, getProject, updateProject } from '@/lib/db';
import { parsedItemsToEntries, parsePastedQuestionsOrQA } from '@/lib/import/parser';

const schema = z.object({
  rawText: z.string().min(1),
  mode: z.enum(['questions', 'qa']).default('qa'),
  defaultMarks: z.number().int().min(1).max(100).default(8),
  projectId: z.string().optional(),
  title: z.string().optional(),
  templateId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }

    const items = parsePastedQuestionsOrQA(parsed.data.rawText, parsed.data.defaultMarks, parsed.data.mode);
    if (parsed.data.projectId) {
      const existing = getProject(parsed.data.projectId);
      if (!existing) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      const newEntries = parsedItemsToEntries(existing.id, items, (existing.entries ?? []).length);
      const updated = updateProject(existing.id, {
        entries: [...(existing.entries ?? []), ...newEntries],
      });
      return NextResponse.json({ project: updated, parsedCount: items.length });
    }

    const created = createProject({
      title: parsed.data.title || 'Pasted Micro Notes',
      templateId: parsed.data.templateId || 'compact-4col',
    });
    const entries = parsedItemsToEntries(created.id, items, 0);
    const updated = updateProject(created.id, { entries });
    return NextResponse.json({ project: updated, parsedCount: items.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to parse pasted content' },
      { status: 500 }
    );
  }
}
