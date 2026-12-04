import { NextRequest, NextResponse } from 'next/server';
import { getProject, updateProject } from '@/lib/db';
import { generateProjectPdf } from '@/lib/export/pdfEngine';
import { checkRateLimit } from '@/lib/security';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`export-pdf:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Export rate limit exceeded.' }, { status: 429 });
  }
  try {
    const body = await req.json();
    const { projectId, projectPatch } = body as {
      projectId: string;
      projectPatch?: Parameters<typeof updateProject>[1];
    };
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 });
    }
    const project = projectPatch ? updateProject(projectId, projectPatch) : getProject(projectId);
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const result = await generateProjectPdf(project);
    return NextResponse.json({
      exportId: result.exportId,
      fileName: result.fileName,
      fileSize: result.fileSize,
      pageCount: result.pageCount,
      inspection: result.inspection,
      downloadUrl: `/api/exports/${result.exportId}/download`,
      previewUrl: `/api/exports/${result.exportId}/download?inline=1`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'PDF export failed' },
      { status: 500 }
    );
  }
}
