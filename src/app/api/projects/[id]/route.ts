import { NextRequest, NextResponse } from 'next/server';
import {
  createProjectVersion,
  deleteProject,
  duplicateProject,
  getProject,
  listProjectVersions,
  updateProject,
} from '@/lib/db';

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  const versions = listProjectVersions(id);
  return NextResponse.json({ project, versions });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    if (body.action === 'duplicate') {
      const copy = duplicateProject(id);
      if (!copy) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      return NextResponse.json({ project: copy });
    }
    if (body.action === 'save_version') {
      const version = createProjectVersion(id, body.note || 'Saved version');
      if (!version) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
      return NextResponse.json({ version, versions: listProjectVersions(id) });
    }
    if (body.action === 'restore_version' && body.versionId) {
      const versions = listProjectVersions(id);
      const found = versions.find((v) => v.id === body.versionId);
      if (!found) return NextResponse.json({ error: 'Version not found' }, { status: 404 });
      const snap = JSON.parse(found.snapshotJson);
      const restored = updateProject(id, {
        title: snap.title,
        subject: snap.subject,
        templateId: snap.templateId,
        pageSettings: snap.pageSettings,
        textStyle: snap.textStyle,
        entries: snap.entries,
      });
      return NextResponse.json({ project: restored, versions: listProjectVersions(id) });
    }

    const updated = updateProject(id, body);
    if (!updated) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    return NextResponse.json({ project: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update project' },
      { status: 500 }
    );
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const ok = deleteProject(id);
  if (!ok) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  return NextResponse.json({ deleted: true });
}
