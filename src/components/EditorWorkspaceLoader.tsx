'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { EditorClient } from '@/components/EditorClient';
import { AmLoadingScreen } from '@/components/ui/DesignSystem';
import { DEFAULT_APP_SETTINGS } from '@/lib/defaults';
import { AuthUserSummary, subscribeToAuth } from '@/lib/firebase/auth';
import {
  loadProjectWorkspace,
  loadUserSettings,
  loadUserTemplates,
} from '@/lib/firebase/firestoreRepo';
import { AppSettings, Project, ProjectVersion, TemplateConfig } from '@/types/micro-notes';

export function EditorWorkspaceLoader() {
  const searchParams = useSearchParams();
  const projectIdParam = searchParams.get('id') || '';
  const autoAiParam = searchParams.get('autoAi') === '1';
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [versions, setVersions] = useState<ProjectVersion[]>([]);
  const [templates, setTemplates] = useState<TemplateConfig[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;

    const pathMatch =
      typeof window !== 'undefined'
        ? window.location.pathname.match(/^\/editor\/([^/]+)\/?$/)
        : null;
    const projectId = projectIdParam || (pathMatch ? decodeURIComponent(pathMatch[1]) : '');

    if (!projectId) {
      setError('No project selected.');
      setLoading(false);
      return;
    }

    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [loaded, tpls, prefs] = await Promise.all([
          loadProjectWorkspace(user?.uid ?? null, projectId),
          loadUserTemplates(),
          loadUserSettings(user?.uid ?? null),
        ]);
        if (!active) return;
        if (!loaded.project) {
          setError('Project not found in your account or browser storage.');
        } else {
          setProject(loaded.project);
          setVersions(loaded.versions);
          setTemplates(tpls);
          setAppSettings(prefs);
          if (loaded.warning) setSyncWarning(loaded.warning);
        }
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Failed to open project.');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, user, projectIdParam]);

  if (loading) {
    return <AmLoadingScreen message="Loading Apna Micro A4 Studio..." />;
  }

  if (error || !project) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#FAFAFA] p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E5E5E5] p-6 text-center space-y-4 shadow-sm">
          <div className="flex justify-center">
            <BrandMark variant="symbol" />
          </div>
          <h1 className="text-lg font-extrabold text-[#111111]">Unable to Open Project</h1>
          <p className="text-sm text-[#525252]">{error || 'Project could not be loaded.'}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E31E24] text-white text-xs font-bold hover:bg-[#C8191E] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Dashboard
            </Link>
            {!user && (
              <Link
                href="/login/"
                className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[#D4D4D4] bg-white text-[#111111] text-xs font-bold hover:bg-[#F5F5F5] transition-colors"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <EditorClient
      initialProject={project}
      initialTemplates={templates}
      initialVersions={versions}
      currentUserUid={user?.uid ?? null}
      initialAppSettings={appSettings}
      initialSyncWarning={syncWarning}
      autoAiOnOpen={autoAiParam}
    />
  );
}
