import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EditorClient } from '@/components/EditorClient';
import { getProject, listProjectVersions, listTemplates } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  const project = getProject(projectId);
  return {
    title: project ? `${project.title} – A4 Studio | Apna Micro` : 'A4 Studio | Apna Micro',
    description: 'Private Apna Micro A4 editing workspace.',
    robots: {
      index: false,
      follow: false,
      nocache: true,
    },
  };
}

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
