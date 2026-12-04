import { DashboardClient } from '@/components/DashboardClient';
import { getAppSettings, listExports, listProjects, listTemplates } from '@/lib/db';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const projects = listProjects();
  const templates = listTemplates();
  const exportsList = listExports();
  const settings = getAppSettings();

  return (
    <DashboardClient
      initialProjects={projects}
      initialTemplates={templates}
      initialExports={exportsList}
      initialSettings={settings}
    />
  );
}
