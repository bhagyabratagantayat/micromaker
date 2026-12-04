import { NextRequest, NextResponse } from 'next/server';
import { getProject, updateProject } from '@/lib/db';
import { generateProjectPngs } from '@/lib/export/pdfEngine';
import { checkRateLimit } from '@/lib/security';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`export-png:${ip}`, 12, 60_000)) {
    return NextResponse.json({ error: 'Export rate limit exceeded.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const { projectId, dpi = 300, includeZip = true, projectPatch } = body as {
      projectId: string;
      dpi?: 150 | 300 | 600;
      includeZip?: boolean;
      projectPatch?: Parameters<typeof updateProject>[1];
    };
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }
    if (![150, 300, 600].includes(Number(dpi))) {
      return NextResponse.json({ error: 'DPI must be 150, 300, or 600.' }, { status: 400 });
    }

    const project = projectPatch ? updateProject(projectId, projectPatch) : getProject(projectId);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const result = await generateProjectPngs(project, Number(dpi) as 150 | 300 | 600, includeZip);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'PNG export failed' },
      { status: 500 }
    );
  }
}
