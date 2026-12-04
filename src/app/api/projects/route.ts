import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createProject, listProjects } from '@/lib/db';

const createSchema = z.object({
  title: z.string().min(1).max(200),
  subject: z.string().max(200).optional(),
  templateId: z.string().max(64).optional(),
  entries: z.array(z.any()).optional(),
  pageSettings: z.record(z.string(), z.any()).optional(),
  textStyle: z.record(z.string(), z.any()).optional(),
});

export async function GET() {
  try {
    const projects = listProjects();
    return NextResponse.json({ projects });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load projects' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, { status: 400 });
    }
    const project = createProject(parsed.data);
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create project' },
      { status: 500 }
    );
  }
}
