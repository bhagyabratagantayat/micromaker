'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Info,
  KeyRound,
  Layers,
  LayoutTemplate,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { AuthPanel } from '@/components/AuthPanel';
import { BrandMark } from '@/components/BrandMark';
import { AmEmptyState, AmStatusBanner, AM_CLASSES } from '@/components/ui/DesignSystem';
import {
  combineAnswersClient,
  condenseMicroNotesClient,
  convertAnswerClient,
  generateClientAiAnswer,
  testClientAiConnection,
} from '@/lib/client/aiEngine';
import { generateClientVectorPdf } from '@/lib/client/pdfGenerator';
import { importImagesOcrInBrowser, importPdfInBrowser } from '@/lib/client/pdfImporter';
import { generateClientPngsAndZip } from '@/lib/client/pngGenerator';
import { BUILTIN_TEMPLATES, DEFAULT_APP_SETTINGS } from '@/lib/defaults';
import {
  AuthUserSummary,
  completeGoogleRedirectSignIn,
  signOutUser,
  subscribeToAuth,
} from '@/lib/firebase/auth';
import {
  createWorkspaceProject,
  deleteWorkspaceProject,
  duplicateWorkspaceProject,
  exportWorkspaceBackupJson,
  importWorkspaceBackupJson,
  listProjectsPaginated,
  loadProjectWorkspace,
  loadUserSettings,
  loadUserTemplates,
  persistUserSettings,
  saveWorkspaceProject,
} from '@/lib/firebase/firestoreRepo';
import { parsedItemsToEntries, parsePastedQuestionsOrQA } from '@/lib/import/parser';
import {
  clearByokSecrets,
  getByokSecrets,
  hasAnyByokKey,
  saveByokSecrets,
} from '@/lib/storage/indexedDbRepo';
import { AppSettings, FontFamilyId, Project, TemplateConfig } from '@/types/micro-notes';

type NavSection = 'dashboard' | 'projects' | 'ai-studio' | 'pdfs' | 'pngs' | 'templates' | 'settings';

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function DashboardClient() {
  const router = useRouter();
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [dataSource, setDataSource] = useState<'firestore' | 'local'>('local');
  const [syncWarning, setSyncWarning] = useState<string | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [nextCursor, setNextCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreProjects, setHasMoreProjects] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(true);

  const [templates, setTemplates] = useState<TemplateConfig[]>(BUILTIN_TEMPLATES);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [hasByok, setHasByok] = useState(false);

  // Modals / Drawers
  const [modalMode, setModalMode] = useState<null | 'create' | 'paste-q' | 'paste-a' | 'pdf' | 'images'>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create / Paste / Import form state
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newTemplateId, setNewTemplateId] = useState('classic-handmade-micro');
  const [pastedText, setPastedText] = useState('');
  const [defaultMarks, setDefaultMarks] = useState(8);
  const [enableScannedOcr, setEnableScannedOcr] = useState(true);
  const [autoAiOnImport, setAutoAiOnImport] = useState(true);
  const [ocrLang, setOcrLang] = useState<'eng+hin' | 'eng' | 'hin'>('eng+hin');

  // Standalone AI Studio state
  const [aiTab, setAiTab] = useState<'generate' | 'convert' | 'combine' | 'condense'>('generate');
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiMarks, setAiMarks] = useState(8);
  const [aiSingleAnswer, setAiSingleAnswer] = useState('');
  const [aiMultiAnswers, setAiMultiAnswers] = useState(['', '', '', '']);
  const [aiPreview, setAiPreview] = useState<{
    answerFormatted: string;
    provider: string;
    reviewNote: string;
  } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  // BYOK Settings inputs (localStorage only — NEVER stored in Firestore)
  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [ollamaUrl, setOllamaUrl] = useState('');
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  // Rename project state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Quick Export Hub state
  const [quickExportDpi, setQuickExportDpi] = useState<150 | 300 | 600>(300);
  const [quickExportBusyId, setQuickExportBusyId] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setModalMode(null);
        setAuthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    completeGoogleRedirectSignIn().catch(() => undefined);
    const unsub = subscribeToAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const refreshWorkspace = useCallback(async (uid: string | null) => {
    setLoadingProjects(true);
    try {
      const [projPage, tpls, prefs] = await Promise.all([
        listProjectsPaginated(uid, 12, null),
        loadUserTemplates(),
        loadUserSettings(uid),
      ]);
      setProjects(projPage.projects);
      setNextCursor(projPage.nextCursor);
      setHasMoreProjects(projPage.hasMore);
      setDataSource(projPage.source);
      setSyncWarning(projPage.warning || null);
      setTemplates(tpls);
      setSettings(prefs);
      setHasByok(hasAnyByokKey());
      setOllamaUrl(getByokSecrets().ollamaBaseUrl || '');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to load workspace');
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void refreshWorkspace(user?.uid ?? null);
  }, [authReady, user, refreshWorkspace]);

  const handleLoadMoreProjects = async () => {
    if (!hasMoreProjects || !nextCursor || !user) return;
    setLoadingProjects(true);
    try {
      const page = await listProjectsPaginated(user.uid, 12, nextCursor);
      setProjects((prev) => [...prev, ...page.projects]);
      setNextCursor(page.nextCursor);
      setHasMoreProjects(page.hasMore);
    } finally {
      setLoadingProjects(false);
    }
  };

  const handleCreateProject = async (templateOverride?: string) => {
    setBusyMsg('Creating project...');
    setErrorMsg(null);
    try {
      const res = await createWorkspaceProject(user?.uid ?? null, {
        title: newTitle.trim() || 'Untitled Micro Notes',
        subject: newSubject.trim(),
        templateId: templateOverride || newTemplateId,
      });
      if (res.warning) setSyncWarning(res.warning);
      router.push(`/editor/?id=${encodeURIComponent(res.project.id)}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Creation failed');
      setBusyMsg(null);
    }
  };

  const handleImportPdf = async (file: File) => {
    setBusyMsg(`Processing "${file.name}" inside your browser...`);
    setErrorMsg(null);
    try {
      const outcome = await importPdfInBrowser(file, {
        ocrLang,
        enableOcrForScanned: enableScannedOcr,
        onProgress: (m) => setBusyMsg(m),
      });
      const created = await createWorkspaceProject(user?.uid ?? null, {
        title: newTitle.trim() || file.name.replace(/\.pdf$/i, '') || 'Imported PDF Notes',
        subject: outcome.subject,
        templateId: newTemplateId,
      });
      const entries = parsedItemsToEntries(created.project.id, outcome.items, 0);
      await saveWorkspaceProject(user?.uid ?? null, { ...created.project, entries });
      const needsAutoAi = autoAiOnImport && entries.some((item) => !item.answerFormatted.trim());
      router.push(
        `/editor/?id=${encodeURIComponent(created.project.id)}${needsAutoAi ? '&autoAi=1' : ''}`
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF import failed');
      setBusyMsg(null);
    }
  };

  const handleImportImages = async (files: FileList) => {
    setBusyMsg(`Running browser OCR on ${files.length} image(s)...`);
    setErrorMsg(null);
    try {
      const outcome = await importImagesOcrInBrowser(Array.from(files), {
        ocrLang,
        onProgress: (m) => setBusyMsg(m),
      });
      const created = await createWorkspaceProject(user?.uid ?? null, {
        title: newTitle.trim() || 'Scanned Image Notes',
        subject: outcome.subject,
        templateId: newTemplateId,
      });
      const entries = parsedItemsToEntries(created.project.id, outcome.items, 0);
      await saveWorkspaceProject(user?.uid ?? null, { ...created.project, entries });
      const needsAutoAi = autoAiOnImport && entries.some((item) => !item.answerFormatted.trim());
      router.push(
        `/editor/?id=${encodeURIComponent(created.project.id)}${needsAutoAi ? '&autoAi=1' : ''}`
      );
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Image OCR failed');
      setBusyMsg(null);
    }
  };

  const handlePasteImport = async (mode: 'questions' | 'qa') => {
    if (!pastedText.trim()) {
      setErrorMsg('Please paste questions or answers first.');
      return;
    }
    setBusyMsg('Parsing pasted content into structured Micro Notes...');
    setErrorMsg(null);
    try {
      const items = parsePastedQuestionsOrQA(pastedText, defaultMarks, mode);
      const created = await createWorkspaceProject(user?.uid ?? null, {
        title: newTitle.trim() || (mode === 'questions' ? 'Question Bank Notes' : 'Study Notes'),
        templateId: newTemplateId,
      });
      const entries = parsedItemsToEntries(created.project.id, items, 0);
      await saveWorkspaceProject(user?.uid ?? null, { ...created.project, entries });
      router.push(`/editor/?id=${encodeURIComponent(created.project.id)}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to parse pasted text');
      setBusyMsg(null);
    }
  };

  const handleDuplicateProject = async (id: string) => {
    const res = await duplicateWorkspaceProject(user?.uid ?? null, id);
    if (res.project) {
      setProjects((prev) => [res.project!, ...prev]);
      setSuccessMsg('Project duplicated');
      setTimeout(() => setSuccessMsg(null), 2500);
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (typeof window !== 'undefined' && !window.confirm('Delete this project and all its Q&As?')) {
      return;
    }
    try {
      await deleteWorkspaceProject(user?.uid ?? null, id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setSuccessMsg('Project deleted');
      setTimeout(() => setSuccessMsg(null), 2500);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Delete failed');
    }
  };

  const handleRenameSubmit = async (id: string) => {
    if (!renameText.trim()) return;
    const loaded = await loadProjectWorkspace(user?.uid ?? null, id);
    if (!loaded.project) return;
    const saved = await saveWorkspaceProject(
      user?.uid ?? null,
      { ...loaded.project, title: renameText.trim() },
      loaded.versions
    );
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, title: saved.project.title } : p)));
    setRenamingId(null);
  };

  const runStandaloneAi = async () => {
    setAiBusy(true);
    setErrorMsg(null);
    setAiPreview(null);
    try {
      const res =
        aiTab === 'generate'
          ? await generateClientAiAnswer({
              questionText: aiQuestion,
              marks: aiMarks,
              settings,
            })
          : aiTab === 'convert'
            ? await convertAnswerClient({
                questionText: aiQuestion,
                existingAnswer: aiSingleAnswer,
                marks: aiMarks,
                settings,
              })
            : aiTab === 'condense'
              ? await condenseMicroNotesClient({
                  questionText: aiQuestion,
                  existingAnswer: aiSingleAnswer,
                  marks: aiMarks,
                  settings,
                })
              : await combineAnswersClient({
                  questionText: aiQuestion,
                  answers: aiMultiAnswers,
                  marks: aiMarks,
                  settings,
                });
      setAiPreview({
        answerFormatted: res.answerFormatted,
        provider: res.provider,
        reviewNote: res.reviewNote,
      });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'AI error');
    } finally {
      setAiBusy(false);
    }
  };

  const createProjectFromAiPreview = async () => {
    if (!aiPreview) return;
    setBusyMsg('Creating A4 Micro Notes project...');
    try {
      const res = await createWorkspaceProject(user?.uid ?? null, {
        title: aiQuestion.slice(0, 48) || 'AI Micro Notes',
        templateId: 'compact-4col',
        entries: [
          {
            questionNumber: 'Q1',
            title: (aiQuestion.slice(0, 60) || 'STUDY TOPIC').toUpperCase(),
            questionText: aiQuestion || 'Study Topic',
            marks: aiMarks,
            answerRaw: aiPreview.answerFormatted,
            answerFormatted: aiPreview.answerFormatted,
            sourceType: aiTab === 'combine' ? 'ai_combined' : 'ai_generated',
            aiStatus: aiTab === 'generate' ? 'generated' : aiTab === 'combine' ? 'combined' : 'converted',
          },
        ],
      });
      router.push(`/editor/?id=${encodeURIComponent(res.project.id)}`);
    } catch (e) {
      setBusyMsg(null);
      setErrorMsg(e instanceof Error ? e.message : 'Failed to create project');
    }
  };

  const saveSettings = async (restoreDefaults = false) => {
    setErrorMsg(null);
    const nextPrefs = restoreDefaults ? DEFAULT_APP_SETTINGS : settings;
    const saved = await persistUserSettings(user?.uid ?? null, nextPrefs);
    setSettings(saved);

    if (!restoreDefaults) {
      saveByokSecrets({
        ...(geminiKey ? { geminiApiKey: geminiKey } : {}),
        ...(openaiKey ? { openaiApiKey: openaiKey } : {}),
        ...(anthropicKey ? { anthropicApiKey: anthropicKey } : {}),
        ...(ollamaUrl.trim() ? { ollamaBaseUrl: ollamaUrl.trim() } : { ollamaBaseUrl: '' }),
      });
      setGeminiKey('');
      setOpenaiKey('');
      setAnthropicKey('');
      setHasByok(hasAnyByokKey());
    }

    setSuccessMsg(restoreDefaults ? 'Restored default studio settings' : 'Settings saved');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleClearByokKeys = () => {
    clearByokSecrets();
    setGeminiKey('');
    setOpenaiKey('');
    setAnthropicKey('');
    setOllamaUrl('');
    setHasByok(false);
    setAiTestResult(null);
    setSuccessMsg('Cleared all session BYOK API keys from this browser');
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleTestAiConnection = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await testClientAiConnection(settings);
      setAiTestResult({ ok: res.ok, message: res.message });
    } catch (e) {
      setAiTestResult({
        ok: false,
        message: e instanceof Error ? e.message : 'AI test failed',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleDownloadBackupJson = async () => {
    setBusyMsg('Exporting portable JSON backup...');
    try {
      const res = await exportWorkspaceBackupJson(user?.uid ?? null);
      triggerDownload(new Blob([res.jsonString], { type: 'application/json' }), res.fileName);
      setSuccessMsg(`Exported ${res.projectCount} project(s) to ${res.fileName}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Backup export failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleImportBackupJson = async (file: File) => {
    setBusyMsg('Validating and importing JSON backup...');
    setErrorMsg(null);
    try {
      const text = await file.text();
      const res = await importWorkspaceBackupJson(text, user?.uid ?? null);
      await refreshWorkspace(user?.uid ?? null);
      setSuccessMsg(
        `Imported ${res.importedCount} project(s)` +
          (res.syncedToFirestore > 0 ? ` (${res.syncedToFirestore} synced to Firestore)` : ' (saved locally)')
      );
      if (res.warnings.length > 0) {
        setSyncWarning(res.warnings[0]);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Invalid backup JSON file');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleQuickExportPdf = async (projectId: string) => {
    setQuickExportBusyId(projectId);
    setErrorMsg(null);
    try {
      const loaded = await loadProjectWorkspace(user?.uid ?? null, projectId);
      if (!loaded.project) throw new Error('Project not found');
      const res = await generateClientVectorPdf(loaded.project);
      triggerDownload(res.blob, res.fileName);
      setSuccessMsg(`Exported vector A4 PDF (${res.pageCount} page(s))`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF export failed');
    } finally {
      setQuickExportBusyId(null);
    }
  };

  const handleQuickExportPngZip = async (projectId: string) => {
    setQuickExportBusyId(projectId);
    setErrorMsg(null);
    try {
      const loaded = await loadProjectWorkspace(user?.uid ?? null, projectId);
      if (!loaded.project) throw new Error('Project not found');
      const res = await generateClientPngsAndZip(loaded.project, quickExportDpi, (m) => setBusyMsg(m));
      triggerDownload(res.bundleZipBlob, res.bundleZipFileName);
      res.pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setSuccessMsg(`Exported ${res.pageCount} page(s) at ${quickExportDpi} DPI + PDF ZIP`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PNG ZIP export failed');
    } finally {
      setQuickExportBusyId(null);
      setBusyMsg(null);
    }
  };

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'projects', label: `My Projects (${projects.length})`, icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'ai-studio', label: 'AI Answer Studio', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'pdfs', label: 'PDF Export Hub', icon: <FileText className="w-4 h-4" /> },
    { id: 'pngs', label: 'PNG & ZIP Hub', icon: <FileImage className="w-4 h-4" /> },
    { id: 'templates', label: 'Templates', icon: <LayoutTemplate className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings & Keys', icon: <SettingsIcon className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-[#FAFAFA] text-[#111111] overflow-x-hidden">
      {/* Mobile Header */}
      <header className="lg:hidden bg-white border-b border-[#E5E5E5] sticky top-0 z-30">
        <div className="h-1 w-full bg-[#E31E24]" aria-hidden="true" />
        <div className="h-14 px-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setNav('dashboard')}
            className="text-left min-w-0 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E31E24] rounded-lg"
          >
            <BrandMark variant="horizontal" compact />
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => (user ? setNav('settings') : setAuthModalOpen(true))}
              aria-label={user ? 'Account settings' : 'Sign in'}
              className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl border border-[#D4D4D4] bg-white hover:border-[#111111] text-[#111111] text-xs font-bold"
            >
              {user ? <UserIcon className="w-3.5 h-3.5 text-[#E31E24]" /> : <LogIn className="w-3.5 h-3.5 text-[#E31E24]" />}
              <span>{user ? user.displayName.split(' ')[0] : 'Sign In'}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="studio-sidebar-nav"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#E5E5E5] bg-white text-[#111111] hover:border-[#E31E24] hover:text-[#E31E24] shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        id="studio-sidebar-nav"
        aria-label="Apna Micro navigation"
        className={`${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] lg:static lg:w-64 bg-white border-r border-[#E5E5E5] shrink-0 lg:min-h-dvh flex flex-col transition-transform duration-200 ease-out shadow-xl lg:shadow-none`}
      >
        <div className="border-b border-[#E5E5E5] bg-white">
          <div className="h-1 w-full bg-[#E31E24]" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2 px-4 py-3">
            <button
              type="button"
              onClick={() => {
                setNav('dashboard');
                setMobileMenuOpen(false);
              }}
              className="text-left min-w-0 cursor-pointer"
            >
              <BrandMark variant="horizontal" compact />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation drawer"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5E5E5] text-[#111111] hover:border-[#E31E24] hover:text-[#E31E24]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Account Box */}
        <div className="p-3 border-b border-[#E5E5E5] bg-[#FAFAFA]">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#111111] truncate">{user.displayName}</div>
                <div className="text-[11px] text-[#525252] truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={() => signOutUser()}
                title="Sign out"
                aria-label="Sign out"
                className="p-2 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#E31E24] hover:text-[#E31E24] text-[#111111] shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] font-bold text-[#525252] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#E31E24] shrink-0" />
                Local Browser Mode (IndexedDB)
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuthModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#111111] hover:bg-[#262626] text-white text-xs font-bold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" /> Sign In / Sync Cloud
              </button>
            </div>
          )}
        </div>

        <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = nav === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => {
                  setNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 min-h-[42px] rounded-xl text-xs font-bold transition-colors border cursor-pointer ${
                  active
                    ? 'bg-[#FEF2F2] text-[#E31E24] border-[#FECACA] border-l-4 border-l-[#E31E24]'
                    : 'text-[#111111] border-transparent hover:bg-[#F5F5F5]'
                }`}
              >
                <span className={active ? 'text-[#E31E24]' : 'text-[#525252]'}>{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[#E5E5E5] space-y-1">
            <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#525252]">
              Apna Micro Info
            </div>
            <Link
              href="/features/"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-[#111111] hover:bg-[#F5F5F5]"
            >
              <Sparkles className="w-4 h-4 text-[#E31E24]" /> Features
            </Link>
            <Link
              href="/about/"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-[#111111] hover:bg-[#F5F5F5]"
            >
              <Info className="w-4 h-4 text-[#E31E24]" /> About Apna Micro
            </Link>
            <Link
              href="/contact/"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-[#111111] hover:bg-[#F5F5F5]"
            >
              <Mail className="w-4 h-4 text-[#E31E24]" /> Contact
            </Link>
            {!user && (
              <Link
                href="/register/"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-[#111111] hover:bg-[#F5F5F5]"
              >
                <UserPlus className="w-4 h-4 text-[#E31E24]" /> Create Account
              </Link>
            )}
          </div>
        </nav>

        <div className="p-3 m-3 rounded-xl bg-[#111111] text-white text-[11px]">
          <div className="font-bold flex items-center justify-between">
            <span>Workspace</span>
            <span className="px-2 py-0.5 rounded-full bg-[#E31E24] text-white text-[10px] font-bold">
              {dataSource === 'firestore' ? 'Synced' : 'Local'}
            </span>
          </div>
          <div className="text-neutral-300 mt-1">
            A4 · {settings.defaultColumns} Col · {settings.defaultFontSize}pt
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto space-y-5">
          {(errorMsg || successMsg || busyMsg || syncWarning) && (
            <div className="space-y-2">
              {(errorMsg || successMsg || busyMsg) && (
                <AmStatusBanner
                  tone={errorMsg ? 'error' : busyMsg ? 'busy' : 'success'}
                  busy={Boolean(busyMsg)}
                  message={errorMsg || busyMsg || successMsg || ''}
                  onDismiss={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                />
              )}
              {syncWarning && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#111111] text-xs font-medium flex items-center justify-between gap-2">
                  <span>{syncWarning}</span>
                  <button type="button" onClick={() => setSyncWarning(null)} aria-label="Dismiss warning" className="p-1 text-[#E31E24]">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* DASHBOARD VIEW */}
          {nav === 'dashboard' && (
            <>
              <section className="bg-white rounded-3xl border border-[#E5E5E5] p-4 sm:p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <h1 className="text-lg sm:text-2xl font-extrabold leading-tight text-[#111111]">
                      Apna Micro Studio
                    </h1>
                    <p className="text-xs text-[#525252]">
                      PDF to AI answers &amp; print-ready A4 micro sheets.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalMode('pdf')}
                      className={`${AM_CLASSES.btnPrimary} flex-1 sm:flex-none px-4 min-h-[44px] text-xs sm:text-sm rounded-2xl`}
                    >
                      <Upload className="w-4 h-4" /> Upload PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalMode('create')}
                      className={`${AM_CLASSES.btnBlack} flex-1 sm:flex-none px-4 min-h-[44px] text-xs sm:text-sm rounded-2xl`}
                    >
                      <Plus className="w-4 h-4" /> Create Micro
                    </button>
                  </div>
                </div>
              </section>

              {/* Quick Actions */}
              <section>
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="text-xs font-extrabold text-[#111111] uppercase tracking-wider">Quick Tools</h2>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setModalMode('pdf')}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <Upload className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">PDF to Answers</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Extract Qs + Groq AI</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalMode('create')}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <FilePlus2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">Create Micro</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Blank A4 sheet</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAiTab('generate');
                      setNav('ai-studio');
                    }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">AI Generator</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Question to answer</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalMode('paste-q')}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <ClipboardList className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">Paste Questions</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Build Q&amp;A deck</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setModalMode('images')}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <ImageIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">Scan Images</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Browser OCR import</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAiTab('combine');
                      setNav('ai-studio');
                    }}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] active:scale-[0.99] text-left transition-all flex items-start gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <div className="p-2 sm:p-2.5 rounded-xl bg-[#FEF2F2] text-[#E31E24] shrink-0">
                      <Layers className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#111111] truncate">Combine Answers</div>
                      <div className="text-[11px] text-[#525252] mt-0.5 line-clamp-1">Merge into 1 sheet</div>
                    </div>
                  </button>
                </div>
              </section>

              {/* Recent Documents */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-extrabold text-[#111111] uppercase tracking-wider">Recent Documents</h2>
                  <button
                    type="button"
                    onClick={() => setNav('projects')}
                    className="text-xs font-bold text-[#E31E24] hover:underline py-1 cursor-pointer"
                  >
                    View All ({projects.length})
                  </button>
                </div>
                {loadingProjects && projects.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white border border-[#E5E5E5] text-center text-xs text-[#525252] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#E31E24]" /> Loading projects...
                  </div>
                ) : projects.length === 0 ? (
                  <AmEmptyState
                    title="No projects yet"
                    description="Upload a PDF or create a micro note to get started."
                    action={
                      <button
                        type="button"
                        onClick={() => setModalMode('create')}
                        className={`${AM_CLASSES.btnPrimary} px-4 py-2 text-xs`}
                      >
                        <Plus className="w-3.5 h-3.5" /> Create Micro Note
                      </button>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {projects.slice(0, 6).map((p) => (
                      <div
                        key={p.id}
                        className="p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#E31E24] transition-all flex flex-col justify-between gap-3 min-w-0"
                      >
                        <div className="min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/editor/?id=${encodeURIComponent(p.id)}`}
                              className="text-sm font-bold text-[#111111] hover:text-[#E31E24] line-clamp-1 break-words"
                            >
                              {p.title}
                            </Link>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#111111] text-white font-bold shrink-0">
                              {p.pageSettings.columns} Col
                            </span>
                          </div>
                          <p className="text-xs text-[#525252] mt-1">
                            {p.entryCount ?? 0} questions · Size {p.textStyle.fontSize}pt
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-[#F5F5F5] text-xs">
                          <span className="text-[11px] text-[#525252]">
                            {(p.updatedAt || '').slice(0, 10)}
                          </span>
                          <Link
                            href={`/editor/?id=${encodeURIComponent(p.id)}`}
                            className="font-bold text-[#E31E24] hover:underline inline-flex items-center gap-1 py-1"
                          >
                            Open Studio <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {/* MY PROJECTS VIEW */}
          {nav === 'projects' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-lg font-extrabold text-[#111111]">
                  My Projects ({projects.length}) · {dataSource === 'firestore' ? 'Cloud Firestore' : 'Local IndexedDB'}
                </h1>
                <button
                  type="button"
                  onClick={() => setModalMode('create')}
                  className={`${AM_CLASSES.btnPrimary} px-3.5 min-h-[40px] text-xs`}
                >
                  <Plus className="w-4 h-4" /> New Project
                </button>
              </div>
              {projects.length === 0 ? (
                <AmEmptyState
                  title="No micro note projects yet"
                  description="Create a new project or import an existing PDF / JSON backup to organize your study sheets here."
                  action={
                    <button
                      type="button"
                      onClick={() => setModalMode('create')}
                      className={`${AM_CLASSES.btnPrimary} px-4 py-2 text-xs`}
                    >
                      <Plus className="w-3.5 h-3.5" /> Create Project
                    </button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {projects.map((p) => (
                    <div key={p.id} className="p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#111111] transition-colors space-y-3 min-w-0">
                      {renamingId === p.id ? (
                        <div className="flex gap-1.5">
                          <input
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            className="flex-1 min-w-0 text-sm sm:text-xs px-2.5 py-1.5 border border-[#E31E24] rounded-lg bg-white text-[#111111] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameSubmit(p.id)}
                            className="px-3 py-1.5 bg-[#E31E24] text-white text-xs font-bold rounded-lg shrink-0 cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/editor/?id=${encodeURIComponent(p.id)}`}
                            className="text-sm font-bold text-[#111111] hover:text-[#E31E24] break-words min-w-0"
                          >
                            {p.title}
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(p.id);
                              setRenameText(p.title);
                            }}
                            className="p-1.5 text-[#525252] hover:text-[#E31E24] shrink-0 cursor-pointer"
                            title="Rename"
                            aria-label={`Rename ${p.title}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="text-xs text-[#525252]">
                        {p.entryCount ?? 0} Q&amp;As · {p.pageSettings.columns} columns · {p.textStyle.fontSize}pt
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-[#F5F5F5]">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDuplicateProject(p.id)}
                            className="p-2 rounded-lg border border-[#E5E5E5] hover:border-[#111111] text-[#111111] cursor-pointer"
                            title="Duplicate"
                            aria-label={`Duplicate ${p.title}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(p.id)}
                            className="p-2 rounded-lg border border-[#E5E5E5] hover:bg-[#FEF2F2] hover:border-[#FECACA] text-[#E31E24] cursor-pointer"
                            title="Delete"
                            aria-label={`Delete ${p.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <Link
                          href={`/editor/?id=${encodeURIComponent(p.id)}`}
                          className="px-3.5 py-2 rounded-xl bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold"
                        >
                          Edit A4 Notes
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {hasMoreProjects && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingProjects}
                    onClick={handleLoadMoreProjects}
                    className={`${AM_CLASSES.btnOutline} px-5 py-2.5 text-xs`}
                  >
                    {loadingProjects ? 'Loading...' : 'Load More Projects'}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* AI ANSWER GENERATOR STUDIO */}
          {nav === 'ai-studio' && (
            <section className="bg-white rounded-3xl border border-[#E5E5E5] p-4 sm:p-5 space-y-4">
              <div>
                <h1 className="text-lg font-extrabold text-[#111111]">AI Answer Studio</h1>
                <p className="text-xs text-[#525252]">Platform Groq AI works automatically after sign-in or offline setup.</p>
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-[#E5E5E5] pb-3">
                {(
                  [
                    ['generate', 'Question → Answer'],
                    ['convert', 'Structure Notes'],
                    ['condense', 'Compact Micro'],
                    ['combine', 'Combine Answers'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    type="button"
                    key={id}
                    onClick={() => {
                      setAiTab(id);
                      setAiPreview(null);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      aiTab === id ? 'bg-[#E31E24] text-white' : 'bg-[#F5F5F5] text-[#111111] hover:bg-[#E5E5E5]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-3">
                  <label className="text-xs font-bold text-[#111111]">Examination Question</label>
                  <input
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="e.g., Explain variable-speed synchronous motor drives."
                    className={`${AM_CLASSES.input} mt-1`}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#111111]">Marks</label>
                  <select
                    value={aiMarks}
                    onChange={(e) => setAiMarks(Number(e.target.value))}
                    className={`${AM_CLASSES.select} mt-1`}
                  >
                    {[2, 4, 6, 8, 16].map((m) => (
                      <option key={m} value={m}>
                        {m} Marks
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(aiTab === 'convert' || aiTab === 'condense') && (
                <div>
                  <label className="text-xs font-bold text-[#111111]">
                    {aiTab === 'condense' ? 'Answer to Compress into Micro Notes' : 'Existing Answer Text'}
                  </label>
                  <textarea
                    rows={6}
                    value={aiSingleAnswer}
                    onChange={(e) => setAiSingleAnswer(e.target.value)}
                    placeholder="Paste your answer text here..."
                    className={`${AM_CLASSES.input} mt-1 p-3`}
                  />
                </div>
              )}

              {aiTab === 'combine' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {aiMultiAnswers.map((ans, idx) => (
                    <div key={idx}>
                      <label className="text-xs font-bold text-[#111111]">Answer Source {idx + 1}</label>
                      <textarea
                        rows={4}
                        value={ans}
                        onChange={(e) =>
                          setAiMultiAnswers((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        }
                        placeholder={`Paste source answer ${idx + 1}...`}
                        className={`${AM_CLASSES.input} mt-1 p-2.5`}
                      />
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={aiBusy}
                onClick={runStandaloneAi}
                className={`${AM_CLASSES.btnPrimary} px-4 py-2.5 text-xs`}
              >
                {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                Run Preview
              </button>

              {aiPreview && (
                <div className="p-4 rounded-xl border border-[#111111] bg-[#FAFAFA] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#111111]">
                      Preview ({aiPreview.provider})
                    </span>
                    <button
                      type="button"
                      onClick={createProjectFromAiPreview}
                      className={`${AM_CLASSES.btnPrimary} px-3 py-1.5 text-xs`}
                    >
                      <Check className="w-3.5 h-3.5" /> Open in A4 Studio
                    </button>
                  </div>
                  <p className="text-[11px] text-[#E31E24] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1 font-medium">
                    {aiPreview.reviewNote}
                  </p>
                  <textarea
                    rows={10}
                    value={aiPreview.answerFormatted}
                    onChange={(e) => setAiPreview({ ...aiPreview, answerFormatted: e.target.value })}
                    className="w-full p-3 text-sm sm:text-xs font-mono border border-[#D4D4D4] rounded-xl bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                  />
                </div>
              )}
            </section>
          )}

          {/* PDF EXPORT HUB */}
          {nav === 'pdfs' && (
            <section className="space-y-3">
              <h1 className="text-lg font-extrabold text-[#111111]">Vector PDF Export</h1>
              {projects.length === 0 ? (
                <AmEmptyState
                  title="No PDFs ready"
                  description="Create or upload a project first."
                  action={
                    <button
                      type="button"
                      onClick={() => setModalMode('create')}
                      className={`${AM_CLASSES.btnPrimary} px-4 py-2 text-xs`}
                    >
                      <Plus className="w-3.5 h-3.5" /> New Micro Note
                    </button>
                  }
                />
              ) : (
                <div className="bg-white rounded-2xl border border-[#E5E5E5] divide-y divide-[#E5E5E5]">
                  {projects.map((p) => (
                    <div key={p.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111111] truncate">{p.title}</div>
                        <div className="text-xs text-[#525252]">
                          {p.entryCount ?? 0} questions · {p.pageSettings.columns} Columns · {p.textStyle.fontSize}pt
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Link
                          href={`/editor/?id=${encodeURIComponent(p.id)}`}
                          className={`${AM_CLASSES.btnOutline} px-3.5 min-h-[38px] text-xs`}
                        >
                          Open Studio
                        </Link>
                        <button
                          type="button"
                          disabled={quickExportBusyId === p.id}
                          onClick={() => handleQuickExportPdf(p.id)}
                          className={`${AM_CLASSES.btnPrimary} px-3.5 min-h-[38px] text-xs`}
                        >
                          {quickExportBusyId === p.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          Download A4 PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PNG & ZIP HUB */}
          {nav === 'pngs' && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-extrabold text-[#111111]">Ultra-HD PNG &amp; ZIP Export Hub</h1>
                  <p className="text-xs text-[#525252]">
                    Renders A4 pages page-by-page inside your browser at 150, 300, or 600 DPI into a PDF + PNG ZIP bundle.
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {([150, 300, 600] as const).map((dpi) => (
                    <button
                      type="button"
                      key={dpi}
                      onClick={() => setQuickExportDpi(dpi)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        quickExportDpi === dpi
                          ? 'bg-[#E31E24] text-white border-[#E31E24]'
                          : 'bg-white border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
                      }`}
                    >
                      {dpi} DPI
                    </button>
                  ))}
                </div>
              </div>
              {projects.length === 0 ? (
                <AmEmptyState
                  title="No documents ready for PNG / ZIP export"
                  description="Create or import a project first to render 150, 300, or 600 DPI PNG pages and ZIP bundles."
                  action={
                    <button
                      type="button"
                      onClick={() => setModalMode('create')}
                      className={`${AM_CLASSES.btnPrimary} px-4 py-2 text-xs`}
                    >
                      <Plus className="w-3.5 h-3.5" /> New Micro Note
                    </button>
                  }
                />
              ) : (
                <div className="bg-white rounded-2xl border border-[#E5E5E5] divide-y divide-[#E5E5E5]">
                  {projects.map((p) => (
                    <div key={p.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#111111] truncate">{p.title}</div>
                        <div className="text-xs text-[#525252]">
                          Target: {quickExportDpi} DPI ({quickExportDpi === 600 ? '4961×7016 px' : quickExportDpi === 300 ? '2480×3508 px' : '1240×1754 px'})
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={quickExportBusyId === p.id}
                        onClick={() => handleQuickExportPngZip(p.id)}
                        className={`${AM_CLASSES.btnBlack} px-3.5 min-h-[38px] text-xs shrink-0 w-full sm:w-auto`}
                      >
                        {quickExportBusyId === p.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E31E24]" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        Export {quickExportDpi} DPI ZIP
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TEMPLATES GALLERY */}
          {nav === 'templates' && (
            <section className="space-y-4">
              <h1 className="text-lg font-extrabold text-[#111111]">Print-Ready A4 Templates</h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-4 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#111111] transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <span className="text-sm font-bold text-[#111111] block">{tpl.name}</span>
                      <span className="inline-block mt-1.5 text-[10px] px-2 py-0.5 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] font-bold">
                        {tpl.previewBadge}
                      </span>
                      <p className="text-xs text-[#525252] mt-2">{tpl.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCreateProject(tpl.id)}
                      className={`${AM_CLASSES.btnPrimary} w-full min-h-[40px] text-xs`}
                    >
                      Use Template
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* SETTINGS & PROFILE */}
          {nav === 'settings' && (
            <section className="bg-white rounded-2xl border border-[#E5E5E5] p-4 sm:p-5 space-y-5 max-w-3xl">
              {/* Profile Card */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#111111] text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                    {user ? user.displayName.slice(0, 1).toUpperCase() : 'G'}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#111111] truncate">
                      {user ? user.displayName : 'Guest Student Workspace'}
                    </div>
                    <div className="text-xs text-[#525252] truncate">
                      {user ? user.email : 'Local Browser Mode (IndexedDB) · Sign in to sync across devices'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {user ? (
                    <button
                      type="button"
                      onClick={() => signOutUser()}
                      className={`${AM_CLASSES.btnOutline} px-3 py-2 text-xs`}
                    >
                      <LogOut className="w-3.5 h-3.5 text-[#E31E24]" /> Sign Out
                    </button>
                  ) : (
                    <>
                      <Link href="/login/" className={`${AM_CLASSES.btnOutline} px-3 py-2 text-xs`}>
                        Sign In
                      </Link>
                      <Link href="/register/" className={`${AM_CLASSES.btnPrimary} px-3 py-2 text-xs`}>
                        Create Account
                      </Link>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-lg font-extrabold text-[#111111]">Studio, AI Keys &amp; Backup Settings</h1>
                <button
                  type="button"
                  onClick={() => saveSettings(true)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#111111] hover:text-[#E31E24] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="font-bold text-[#111111]">Default Font Size (3–24 pt)</label>
                  <input
                    type="number"
                    min={3}
                    max={24}
                    step={0.5}
                    value={settings.defaultFontSize}
                    onChange={(e) => setSettings({ ...settings, defaultFontSize: Number(e.target.value) })}
                    className={`${AM_CLASSES.input} mt-1`}
                  />
                </div>
                <div>
                  <label className="font-bold text-[#111111]">Default Font Family</label>
                  <select
                    value={settings.defaultFontFamily}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultFontFamily: e.target.value as FontFamilyId })
                    }
                    className={`${AM_CLASSES.select} mt-1`}
                  >
                    <option value="times">Times New Roman / Serif</option>
                    <option value="inter">Inter / Clean Sans</option>
                    <option value="georgia">Georgia Serif</option>
                    <option value="arial">Arial / Sans</option>
                    <option value="mono">Monospace</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#111111]">Default Column Count</label>
                  <select
                    value={settings.defaultColumns}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultColumns: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 })
                    }
                    className={`${AM_CLASSES.select} mt-1`}
                  >
                    <option value={1}>1 Column</option>
                    <option value={2}>2 Columns</option>
                    <option value={3}>3 Columns</option>
                    <option value={4}>4 Columns</option>
                    <option value={5}>5 Columns</option>
                    <option value={6}>6 Columns</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#111111]">Default PNG DPI</label>
                  <select
                    value={settings.defaultDpi}
                    onChange={(e) =>
                      setSettings({ ...settings, defaultDpi: Number(e.target.value) as 150 | 300 | 600 })
                    }
                    className={`${AM_CLASSES.select} mt-1`}
                  >
                    <option value={150}>150 DPI</option>
                    <option value={300}>300 DPI (Default Print)</option>
                    <option value={600}>600 DPI (Ultra-HD)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#111111]">AI Provider</label>
                  <select
                    value={settings.aiProvider}
                    onChange={(e) =>
                      setSettings({ ...settings, aiProvider: e.target.value as AppSettings['aiProvider'] })
                    }
                    className={`${AM_CLASSES.select} mt-1`}
                  >
                    <option value="auto">Platform AI (Groq Auto · Default)</option>
                    <option value="platform-groq">Platform Groq Server Only</option>
                    <option value="firebase-ai">Firebase AI Logic (Optional)</option>
                    <option value="gemini">Google Gemini (Optional BYOK)</option>
                    <option value="openai">OpenAI / Compatible (Optional BYOK)</option>
                    <option value="anthropic">Anthropic Claude (Optional BYOK)</option>
                    <option value="ollama">Local Ollama (127.0.0.1:11434)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#111111]">AI Model Override (Optional)</label>
                  <input
                    value={settings.aiModel}
                    onChange={(e) => setSettings({ ...settings, aiModel: e.target.value })}
                    placeholder="e.g., gemini-2.5-flash or gpt-4o-mini"
                    className={`${AM_CLASSES.input} mt-1`}
                  />
                </div>
              </div>

              {/* BYOK Disclosure & Storage */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#111111] flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#E31E24]" />
                    Bring Your Own AI Key (Session-Only — Clears on Close)
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      hasByok ? 'bg-[#111111] text-white' : 'bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24]'
                    }`}
                  >
                    {hasByok ? 'Session BYOK Active' : 'No Session BYOK Key'}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[11px] text-[#525252] leading-relaxed">
                  <strong className="text-[#E31E24]">Security Warning:</strong> Optional BYOK keys are stored only in this tab&apos;s browser <code>sessionStorage</code> (never in persistent <code>localStorage</code> or Cloud Firestore) and automatically vanish when you close this tab/browser. Because browser-direct requests send your key from this origin, malicious browser extensions or compromised scripts could read keys active in memory—use a spending-capped key or signed-in Platform AI whenever possible.
                </div>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="Set GEMINI_API_KEY (leave blank to keep existing)"
                  className={AM_CLASSES.input}
                />
                <input
                  type="password"
                  value={openaiKey}
                  onChange={(e) => setOpenaiKey(e.target.value)}
                  placeholder="Set OPENAI_API_KEY (leave blank to keep existing)"
                  className={AM_CLASSES.input}
                />
                <input
                  type="password"
                  value={anthropicKey}
                  onChange={(e) => setAnthropicKey(e.target.value)}
                  placeholder="Set ANTHROPIC_API_KEY (leave blank to keep existing)"
                  className={AM_CLASSES.input}
                />
                <input
                  type="url"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="Optional local Ollama URL (e.g., http://127.0.0.1:11434)"
                  className={AM_CLASSES.input}
                />
                {hasByok && (
                  <button
                    type="button"
                    onClick={handleClearByokKeys}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#E31E24] text-[11px] font-bold hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear Saved API Keys from Browser
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => saveSettings(false)}
                  className={`${AM_CLASSES.btnPrimary} px-5 py-2.5 text-xs`}
                >
                  Save Settings
                </button>
                <button
                  type="button"
                  disabled={testingAi}
                  onClick={handleTestAiConnection}
                  className={`${AM_CLASSES.btnRedOutline} px-4 py-2.5 text-xs`}
                >
                  {testingAi ? 'Testing AI...' : 'Test AI Connection'}
                </button>
              </div>

              {aiTestResult && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold ${
                    aiTestResult.ok
                      ? 'bg-white text-[#111111] border border-[#111111]'
                      : 'bg-[#FEF2F2] text-[#E31E24] border border-[#FECACA]'
                  }`}
                >
                  {aiTestResult.message}
                </div>
              )}

              {/* Portable Backup & SQLite Migration */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] space-y-3 text-xs">
                <div>
                  <div className="font-bold text-[#111111] flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-[#E31E24]" />
                    Workspace Backup, Restore &amp; SQLite Migration (.json)
                  </div>
                  <p className="text-[11px] text-[#525252] mt-0.5">
                    Download all projects, Q&amp;As, and embedded diagrams as a portable JSON backup, or import a backup (including <code>data/sqlite_migration_backup.json</code> exported from legacy SQLite).
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBackupJson}
                    className={`${AM_CLASSES.btnBlack} px-3.5 py-2 text-xs`}
                  >
                    <Download className="w-3.5 h-3.5" /> Download Backup (.json)
                  </button>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4D4D4] bg-white text-[#111111] font-bold cursor-pointer hover:border-[#111111]">
                    <Upload className="w-3.5 h-3.5 text-[#E31E24]" /> Import / Restore Backup
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImportBackupJson(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Spark Architecture Status */}
              <div className="p-4 rounded-xl bg-[#111111] text-white text-[11px] space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#E31E24]" /> Firebase Spark Free Architecture Status
                </div>
                <div className="text-neutral-300">Account: {user ? `${user.email} (Authenticated)` : 'Local Offline Mode (IndexedDB)'}</div>
                <div className="text-neutral-300">Database Mode: {dataSource === 'firestore' ? 'Cloud Firestore + Offline Persistence' : 'Browser IndexedDB'}</div>
                <div className="text-neutral-300">PDF / PNG / OCR Engines: 100% Client-Side (pdf-lib, pdfjs-dist, jszip, tesseract.js)</div>
              </div>
            </section>
          )}
        </main>

        <footer className="hidden lg:block border-t border-[#E5E5E5] bg-white px-6 py-4 mt-6">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <BrandMark variant="horizontal" compact />
            <nav aria-label="Footer links" className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-[#111111]">
              <Link href="/features/" className="hover:text-[#E31E24] py-1">
                Features
              </Link>
              <Link href="/about/" className="hover:text-[#E31E24] py-1">
                About
              </Link>
              <Link href="/contact/" className="hover:text-[#E31E24] py-1">
                Contact
              </Link>
              <Link href="/login/" className="hover:text-[#E31E24] py-1">
                Sign In
              </Link>
              <Link href="/register/" className="hover:text-[#E31E24] py-1">
                Register
              </Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* Android-Style Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E5E5] grid grid-cols-5 h-16 px-1 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', Icon: BookOpen, action: () => setNav('dashboard') },
            { id: 'projects', label: 'Projects', Icon: FolderOpen, action: () => setNav('projects') },
            { id: 'upload', label: 'PDF', Icon: Plus, action: () => setModalMode('pdf') },
            { id: 'ai-studio', label: 'AI', Icon: Sparkles, action: () => setNav('ai-studio') },
            { id: 'settings', label: 'Settings', Icon: SettingsIcon, action: () => setNav('settings') },
          ] as const
        ).map((item) => {
          const active = nav === item.id;
          const isCta = item.id === 'upload';
          const Icon = item.Icon;
          return (
            <button
              type="button"
              key={item.id}
              onClick={item.action}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[10px] font-bold transition-colors cursor-pointer ${
                active ? 'text-[#E31E24]' : 'text-[#525252] hover:text-[#111111]'
              }`}
            >
              <span
                className={`flex items-center justify-center rounded-full transition-colors ${
                  isCta
                    ? 'w-10 h-7 bg-[#E31E24] text-white'
                    : active
                      ? 'px-3 py-0.5 bg-[#FEF2F2] text-[#E31E24]'
                      : 'px-3 py-0.5'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* AUTH MODAL (Android Bottom Sheet on Mobile) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="max-w-md w-full max-h-[90dvh] overflow-y-auto relative rounded-t-3xl sm:rounded-2xl bg-white">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close sign in dialog"
              className="absolute top-3 right-3 z-10 p-2 rounded-lg text-[#525252] hover:text-[#E31E24] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <AuthPanel
              compact
              onSuccess={() => setAuthModalOpen(false)}
              onContinueOffline={() => setAuthModalOpen(false)}
            />
          </div>
        </div>
      )}

      {/* QUICK ACTION MODAL (Android Bottom Sheet on Mobile) */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4"
        >
          <div className="bg-white border border-[#E5E5E5] rounded-t-3xl sm:rounded-2xl max-w-lg w-full max-h-[88dvh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
            <div className="w-10 h-1 bg-[#D4D4D4] rounded-full mx-auto sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] pb-3">
              <div className="flex items-center gap-2 min-w-0">
                <BrandMark variant="symbol" compact />
                <h2 className="text-base font-extrabold text-[#111111] truncate">
                  {modalMode === 'create' && 'Create Micro Note'}
                  {modalMode === 'pdf' && 'Upload Question PDF'}
                  {modalMode === 'images' && 'Scan Page Images'}
                  {modalMode === 'paste-q' && 'Paste Questions'}
                  {modalMode === 'paste-a' && 'Paste Answers'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                className="p-2 text-[#525252] hover:text-[#E31E24] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm sm:text-xs">
              {(errorMsg || busyMsg) && (
                <AmStatusBanner
                  tone={errorMsg ? 'error' : 'busy'}
                  busy={Boolean(busyMsg && !errorMsg)}
                  message={errorMsg || busyMsg || ''}
                  onDismiss={errorMsg ? () => setErrorMsg(null) : undefined}
                />
              )}
              <div>
                <label className="font-bold text-[#111111]">Project Title</label>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., PCAC4002 Cloud & Application Development"
                  className={`${AM_CLASSES.input} mt-1`}
                />
              </div>
              <div>
                <label className="font-bold text-[#111111]">Template</label>
                <select
                  value={newTemplateId}
                  onChange={(e) => setNewTemplateId(e.target.value)}
                  className={`${AM_CLASSES.select} mt-1`}
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.previewBadge})
                    </option>
                  ))}
                </select>
              </div>

              {modalMode === 'create' && (
                <>
                  <div>
                    <label className="font-bold text-[#111111]">Subject (Optional)</label>
                    <input
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      placeholder="e.g., Semester 7 · Engineering"
                      className={`${AM_CLASSES.input} mt-1`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCreateProject()}
                    className={`${AM_CLASSES.btnPrimary} w-full py-2.5 text-xs`}
                  >
                    Open A4 Studio
                  </button>
                </>
              )}

              {(modalMode === 'pdf' || modalMode === 'images') && (
                <div className="space-y-2">
                  <div>
                    <label className="font-bold text-[#111111]">Browser OCR Language</label>
                    <select
                      value={ocrLang}
                      onChange={(e) => setOcrLang(e.target.value as 'eng+hin' | 'eng' | 'hin')}
                      className={`${AM_CLASSES.select} mt-1`}
                    >
                      <option value="eng+hin">English + Hindi (Bilingual)</option>
                      <option value="eng">English Only (Fastest)</option>
                      <option value="hin">Hindi (Devanagari)</option>
                    </select>
                  </div>
                  {modalMode === 'pdf' && (
                    <div className="space-y-2 pt-1">
                      <label className="flex items-center gap-2 text-xs font-bold text-[#111111] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoAiOnImport}
                          onChange={(e) => setAutoAiOnImport(e.target.checked)}
                          className="accent-[#E31E24]"
                        />
                        Auto-generate answers with Platform AI (Groq)
                      </label>
                      <label className="flex items-center gap-2 text-xs text-[#525252] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={enableScannedOcr}
                          onChange={(e) => setEnableScannedOcr(e.target.checked)}
                          className="accent-[#E31E24]"
                        />
                        Enable OCR for scanned PDFs (up to 15 pages)
                      </label>
                    </div>
                  )}
                </div>
              )}

              {modalMode === 'pdf' && (
                <label className="block p-6 border-2 border-dashed border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2]/40 rounded-2xl text-center cursor-pointer transition-colors">
                  <Upload className="w-7 h-7 text-[#E31E24] mx-auto mb-2" />
                  <div className="font-bold text-[#111111]">Click to select a PDF file</div>
                  <div className="text-[11px] text-[#525252] mt-1">
                    Processed locally in your browser (up to 50 MB; scanned OCR capped at 15 pages)
                  </div>
                  <input
                    type="file"
                    accept=".pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportPdf(f);
                    }}
                  />
                </label>
              )}

              {modalMode === 'images' && (
                <label className="block p-6 border-2 border-dashed border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2]/40 rounded-2xl text-center cursor-pointer transition-colors">
                  <ImageIcon className="w-7 h-7 text-[#E31E24] mx-auto mb-2" />
                  <div className="font-bold text-[#111111]">Select one or more page images</div>
                  <div className="text-[11px] text-[#525252] mt-1">PNG, JPG, WEBP, TIFF supported locally</div>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) handleImportImages(e.target.files);
                    }}
                  />
                </label>
              )}

              {(modalMode === 'paste-q' || modalMode === 'paste-a') && (
                <>
                  <div>
                    <label className="font-bold text-[#111111]">Default Marks</label>
                    <select
                      value={defaultMarks}
                      onChange={(e) => setDefaultMarks(Number(e.target.value))}
                      className={`${AM_CLASSES.select} mt-1`}
                    >
                      {[2, 4, 6, 8, 16].map((m) => (
                        <option key={m} value={m}>
                          {m} Marks
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-[#111111]">
                      {modalMode === 'paste-q' ? 'Paste Questions (one per line or numbered)' : 'Paste Questions & Answers'}
                    </label>
                    <textarea
                      rows={7}
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder={
                        modalMode === 'paste-q'
                          ? '1. Explain regenerative braking of a DC motor.\n2. Explain dynamic braking of a DC motor.'
                          : 'Question 1:\nExplain regenerative braking...\nAnswer:\n1. Introduction\n...'
                      }
                      className={`${AM_CLASSES.input} mt-1 p-3 font-mono`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePasteImport(modalMode === 'paste-q' ? 'questions' : 'qa')}
                    className={`${AM_CLASSES.btnPrimary} w-full py-2.5 text-xs`}
                  >
                    Parse &amp; Open A4 Studio
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
