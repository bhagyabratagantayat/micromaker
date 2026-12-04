import { notFound } from 'next/navigation';
import { EditorClient } from '@/components/EditorClient';
import { getProject, listProjectVersions, listTemplates } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default async function EditorPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = getProject(projectId);
  if (!project) {
    notFound();
  }
  const templates = listTemplates();
  const versions = listProjectVersions(projectId);

  return (
    <EditorClient
      initialProject={project}
      initialTemplates={templates}
      initialVersions={versions}
    />
  );
}
