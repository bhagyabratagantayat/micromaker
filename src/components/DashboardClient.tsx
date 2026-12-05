'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Info,
  Layers,
  LayoutTemplate,
  Loader2,
  Mail,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { AppSettings, ExportRecord, FontFamilyId, Project, TemplateConfig } from '@/types/micro-notes';

interface DashboardClientProps {
  initialProjects: Project[];
  initialTemplates: TemplateConfig[];
  initialExports: ExportRecord[];
  initialSettings: AppSettings;
}

type NavSection = 'dashboard' | 'projects' | 'ai-studio' | 'pdfs' | 'pngs' | 'templates' | 'settings';

export function DashboardClient({
  initialProjects,
  initialTemplates,
  initialExports,
  initialSettings,
}: DashboardClientProps) {
  const router = useRouter();
  const [nav, setNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setModalMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [exportsList] = useState<ExportRecord[]>(initialExports);
  const [settings, setSettings] = useState<AppSettings>(initialSettings);

  // Modals / Drawers
  const [modalMode, setModalMode] = useState<null | 'create' | 'paste-q' | 'paste-a' | 'pdf' | 'images'>(null);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create / Paste form state
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newTemplateId, setNewTemplateId] = useState('compact-4col');
  const [pastedText, setPastedText] = useState('');
  const [defaultMarks, setDefaultMarks] = useState(8);

  // Standalone AI Studio state
  const [aiTab, setAiTab] = useState<'generate' | 'convert' | 'combine'>('generate');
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

  // Settings secrets input (write-only to server)
  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [ocrLang, setOcrLang] = useState<'eng+hin' | 'eng' | 'hin'>('eng+hin');
  const [aiTestResult, setAiTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  // Rename project state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const handleCreateProject = async (templateOverride?: string) => {
    setBusyMsg('Creating project...');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim() || 'Untitled Micro Notes',
          subject: newSubject.trim(),
          templateId: templateOverride || newTemplateId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create project');
      router.push(`/editor/${data.project.id}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Creation failed');
      setBusyMsg(null);
    }
  };

  const handleImportPdf = async (file: File) => {
    setBusyMsg(`Processing "${file.name}" (extracting text & running OCR if scanned)...`);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', newTitle.trim() || file.name.replace(/\.pdf$/i, ''));
      fd.append('templateId', newTemplateId);
      fd.append('ocrLang', ocrLang);
      const res = await fetch('/api/import/pdf', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDF import failed');
      router.push(`/editor/${data.project.id}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF import failed');
      setBusyMsg(null);
    }
  };

  const handleImportImages = async (files: FileList) => {
    setBusyMsg(`Running OCR on ${files.length} image(s)...`);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append('files', f));
      fd.append('title', newTitle.trim() || 'Scanned Image Notes');
      fd.append('templateId', newTemplateId);
      fd.append('ocrLang', ocrLang);
      const res = await fetch('/api/import/images', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Image OCR failed');
      router.push(`/editor/${data.project.id}`);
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
      const res = await fetch('/api/import/parse-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText: pastedText,
          mode,
          defaultMarks,
          title: newTitle.trim() || (mode === 'questions' ? 'Question Bank Notes' : 'Study Notes'),
          templateId: newTemplateId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      router.push(`/editor/${data.project.id}`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Failed to parse');
      setBusyMsg(null);
    }
  };

  const handleDuplicateProject = async (id: string) => {
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'duplicate' }),
    });
    const data = await res.json();
    if (res.ok && data.project) {
      setProjects((prev) => [data.project, ...prev]);
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (typeof window !== 'undefined' && !window.confirm('Delete this project and all its Q&As?')) {
      return;
    }
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setSuccessMsg('Project deleted safely');
      setTimeout(() => setSuccessMsg(null), 2500);
    }
  };

  const handleTestAiConnection = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await fetch('/api/ai/test', { method: 'POST' });
      const data = await res.json();
      setAiTestResult({
        ok: Boolean(data.ok),
        message: data.message || data.error || 'Connection test completed.',
      });
    } catch (e) {
      setAiTestResult({
        ok: false,
        message: e instanceof Error ? e.message : 'Network error testing AI provider.',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleRestoreDatabase = async (file: File) => {
    setBusyMsg('Validating and restoring SQLite database backup...');
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/database/backup', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Database restore failed');
      setSuccessMsg(`Database restored (${data.projectsCount} projects). Reloading...`);
      setTimeout(() => window.location.reload(), 900);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Restore failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleRenameSubmit = async (id: string) => {
    if (!renameText.trim()) return;
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: renameText.trim() }),
    });
    const data = await res.json();
    if (res.ok && data.project) {
      setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, title: data.project.title } : p)));
      setRenamingId(null);
    }
  };

  const runStandaloneAi = async () => {
    setAiBusy(true);
    setErrorMsg(null);
    setAiPreview(null);
    try {
      let res: Response;
      if (aiTab === 'generate') {
        res = await fetch('/api/ai/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionText: aiQuestion, marks: aiMarks, includeDiagramSuggestion: true }),
        });
      } else if (aiTab === 'convert') {
        res = await fetch('/api/ai/convert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionText: aiQuestion, existingAnswer: aiSingleAnswer, marks: aiMarks }),
        });
      } else {
        res = await fetch('/api/ai/combine', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionText: aiQuestion, answers: aiMultiAnswers, marks: aiMarks }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI processing failed');
      setAiPreview({
        answerFormatted: data.answerFormatted,
        provider: data.provider,
        reviewNote: data.reviewNote,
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
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: aiQuestion.slice(0, 48) || 'AI Micro Notes',
        templateId: 'compact-4col',
        entries: [
          {
            questionNumber: 'Q1',
            title: aiQuestion.slice(0, 60).toUpperCase(),
            questionText: aiQuestion || 'Study Topic',
            marks: aiMarks,
            answerRaw: aiPreview.answerFormatted,
            answerFormatted: aiPreview.answerFormatted,
            sourceType: aiTab === 'combine' ? 'ai_combined' : 'ai_generated',
            aiStatus: aiTab === 'generate' ? 'generated' : aiTab === 'combine' ? 'combined' : 'converted',
          },
        ],
      }),
    });
    const data = await res.json();
    if (res.ok && data.project) {
      router.push(`/editor/${data.project.id}`);
    } else {
      setBusyMsg(null);
      setErrorMsg(data.error || 'Failed to create project');
    }
  };

  const saveSettings = async (restoreDefaults = false) => {
    setErrorMsg(null);
    const payload = restoreDefaults
      ? { restoreDefaults: true }
      : {
          ...settings,
          aiSecrets: {
            ...(geminiKey ? { geminiApiKey: geminiKey } : {}),
            ...(openaiKey ? { openaiApiKey: openaiKey } : {}),
            ...(anthropicKey ? { anthropicApiKey: anthropicKey } : {}),
          },
        };
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok && data.settings) {
      setSettings(data.settings);
      setGeminiKey('');
      setOpenaiKey('');
      setAnthropicKey('');
      setSuccessMsg(restoreDefaults ? 'Restored default settings' : 'Settings saved securely');
      setTimeout(() => setSuccessMsg(null), 3000);
    }
  };

  const pdfExports = exportsList.filter((e) => e.format === 'pdf');
  const pngExports = exportsList.filter((e) => e.format === 'png' || e.format === 'zip');

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'dashboard', label: 'Dashboard', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'projects', label: `My Projects (${projects.length})`, icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'ai-studio', label: 'AI Answer Generator', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'pdfs', label: `Exported PDFs (${pdfExports.length})`, icon: <FileText className="w-4 h-4" /> },
    { id: 'pngs', label: `Exported PNGs (${pngExports.length})`, icon: <FileImage className="w-4 h-4" /> },
    { id: 'templates', label: 'Templates', icon: <LayoutTemplate className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row bg-slate-50 overflow-x-hidden">
      {/* Mobile Header */}
      <header className="lg:hidden h-15 bg-blue-700 text-white px-3.5 flex items-center justify-between gap-2 shadow-sm sticky top-0 z-30">
        <button
          type="button"
          onClick={() => setNav('dashboard')}
          className="text-left min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg"
        >
          <BrandMark compact inverted showTagline />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          aria-controls="studio-sidebar-nav"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          className="inline-flex items-center justify-center w-11 h-11 rounded-xl hover:bg-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar (Slide-over drawer on mobile, static sidebar on desktop) */}
      <aside
        id="studio-sidebar-nav"
        aria-label="Apna Micro navigation"
        className={`${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] lg:static lg:w-64 bg-white border-r border-slate-200 shrink-0 lg:min-h-dvh flex flex-col transition-transform duration-200 ease-out shadow-xl lg:shadow-none`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200 bg-blue-700 text-white">
          <BrandMark compact inverted showTagline />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation drawer"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-blue-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => {
                setNav(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 min-h-[42px] rounded-xl text-xs font-semibold transition-colors ${
                nav === item.id
                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </button>
          ))}

          <div className="pt-3 mt-3 border-t border-slate-200 space-y-1">
            <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Apna Micro Info
            </div>
            <Link
              href="/features"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Sparkles className="w-4 h-4 text-blue-700" /> Features
            </Link>
            <Link
              href="/about"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Info className="w-4 h-4 text-blue-700" /> About Apna Micro
            </Link>
            <Link
              href="/contact"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 min-h-[40px] rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Mail className="w-4 h-4 text-blue-700" /> Contact
            </Link>
          </div>
        </nav>

        <div className="p-3 m-3 rounded-xl bg-blue-50 border border-blue-100 text-[11px] text-blue-900">
          <div className="font-bold">Default A4 Print Spec</div>
          <div className="text-blue-800 mt-0.5">
            210 × 297 mm · Size {settings.defaultFontSize} · {settings.defaultDpi} DPI
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
        {(errorMsg || successMsg || busyMsg) && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center justify-between ${
              errorMsg
                ? 'bg-red-50 text-red-700 border border-red-200'
                : busyMsg
                  ? 'bg-blue-50 text-blue-800 border border-blue-200'
                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {busyMsg && <Loader2 className="w-4 h-4 animate-spin" />}
              {errorMsg || busyMsg || successMsg}
            </span>
            <button
              onClick={() => {
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* DASHBOARD VIEW */}
        {nav === 'dashboard' && (
          <>
            <section className="bg-gradient-to-r from-blue-700 to-blue-600 rounded-2xl p-4 sm:p-6 text-white shadow-md">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-blue-100 mb-1">
                    Bade Answers, Chhote Notes. Apna Micro!
                  </p>
                  <h1 className="text-xl sm:text-2xl font-extrabold leading-snug">
                    Apna Micro – Create Exam-Ready A4 Micro Notes
                  </h1>
                  <p className="text-xs sm:text-sm text-blue-50 mt-1.5 max-w-2xl leading-relaxed">
                    Import question banks, OCR scanned answer sheets, generate or combine answers with AI, customize
                    columns &amp; typography, and export genuine vector PDFs &amp; Ultra-HD 300/600 DPI PNGs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('create')}
                  className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-white text-blue-700 hover:bg-blue-50 text-xs sm:text-sm font-bold shadow-sm shrink-0 w-full md:w-auto"
                >
                  <Plus className="w-4 h-4" /> Create New Micro Notes
                </button>
              </div>
            </section>

            {/* Quick Input & Creation Cards */}
            <section>
              <h2 className="text-sm font-bold text-slate-800 mb-3">Quick Workflows</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setModalMode('create')}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <FilePlus2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Create New Micro Notes</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Start a blank A4 studio project with live column & font controls.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('pdf')}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Import PDF</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Extract questions from vector PDFs or OCR scanned multi-column PDFs.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('images')}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Import Images</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Batch upload JPG/PNG/WEBP study photos & extract editable text.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('paste-q')}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Paste Questions</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Paste numbered exam questions & auto-build a structured study deck.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('paste-a')}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Paste Answers</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Paste existing Q&A sets or notes and paginate neatly across A4 pages.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAiTab('generate');
                    setNav('ai-studio');
                  }}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Generate Answers with AI</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Generate 2, 4, 6, 8, or 16-mark answers and format existing notes.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAiTab('combine');
                    setNav('ai-studio');
                  }}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-500 hover:shadow-sm text-left transition-all flex items-start gap-3 min-w-0"
                >
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900">Combine Multiple Answers</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Merge 2–4+ answers into one deduplicated, exam-ready micro note.
                    </div>
                  </div>
                </button>
              </div>
            </section>

            {/* Recent Documents */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-800">Recent Documents</h2>
                <button onClick={() => setNav('projects')} className="text-xs font-semibold text-blue-700 hover:underline py-1">
                  View All ({projects.length})
                </button>
              </div>
              {projects.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white border border-dashed border-slate-300 text-center">
                  <p className="text-sm font-semibold text-slate-700">No projects saved yet</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Click &quot;Create New Micro Notes&quot; or &quot;Import PDF&quot; above to begin.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {projects.slice(0, 6).map((p) => (
                    <div
                      key={p.id}
                      className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-blue-400 transition-all flex flex-col justify-between gap-3 min-w-0"
                    >
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/editor/${p.id}`}
                            className="text-sm font-bold text-slate-900 hover:text-blue-700 line-clamp-1 break-words"
                          >
                            {p.title}
                          </Link>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold shrink-0">
                            {p.pageSettings.columns} Col
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          {p.entryCount ?? 0} questions · Size {p.textStyle.fontSize}pt
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                        <span className="text-[11px] text-slate-600">
                          {(p.updatedAt || '').slice(0, 10)}
                        </span>
                        <Link
                          href={`/editor/${p.id}`}
                          className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 py-1"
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
              <h1 className="text-lg font-bold text-slate-900">My Projects ({projects.length})</h1>
              <button
                type="button"
                onClick={() => setModalMode('create')}
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl bg-blue-600 text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" /> New Project
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {projects.map((p) => (
                <div key={p.id} className="p-4 rounded-2xl bg-white border border-slate-200 space-y-3 min-w-0">
                  {renamingId === p.id ? (
                    <div className="flex gap-1.5">
                      <input
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="flex-1 min-w-0 text-sm sm:text-xs px-2.5 py-1.5 border border-blue-400 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameSubmit(p.id)}
                        className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-lg shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/editor/${p.id}`} className="text-sm font-bold text-slate-900 hover:text-blue-700 break-words min-w-0">
                        {p.title}
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(p.id);
                          setRenameText(p.title);
                        }}
                        className="p-1.5 text-slate-600 hover:text-blue-700 shrink-0"
                        title="Rename"
                        aria-label={`Rename ${p.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="text-xs text-slate-600">
                    {p.entryCount ?? 0} Q&amp;As · {p.pageSettings.columns} columns · {p.textStyle.fontSize}pt
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDuplicateProject(p.id)}
                        className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
                        title="Duplicate"
                        aria-label={`Duplicate ${p.title}`}
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(p.id)}
                        className="p-2 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600"
                        title="Delete"
                        aria-label={`Delete ${p.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <Link
                      href={`/editor/${p.id}`}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      Edit A4 Notes
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* AI ANSWER GENERATOR STUDIO */}
        {nav === 'ai-studio' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">AI Answer Generator &amp; Consolidator</h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Mode A generates answers by marks (requires configured AI API key). Modes B &amp; C also work natively
                with deterministic structuring &amp; multi-source deduplication.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              {(
                [
                  ['generate', 'Mode A: Question → Answer'],
                  ['convert', 'Mode B: Existing Answer → Micro Notes'],
                  ['combine', 'Mode C: Multiple Answers → 1 Answer'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    setAiTab(id);
                    setAiPreview(null);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold ${
                    aiTab === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-3">
                <label className="text-xs font-semibold text-slate-700">Examination Question</label>
                <input
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder="e.g., Explain variable-speed synchronous motor drives."
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">Marks</label>
                <select
                  value={aiMarks}
                  onChange={(e) => setAiMarks(Number(e.target.value))}
                  className="w-full mt-1 px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                >
                  {[2, 4, 6, 8, 16].map((m) => (
                    <option key={m} value={m}>
                      {m} Marks
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {aiTab === 'convert' && (
              <div>
                <label className="text-xs font-semibold text-slate-700">Existing Answer Text</label>
                <textarea
                  rows={6}
                  value={aiSingleAnswer}
                  onChange={(e) => setAiSingleAnswer(e.target.value)}
                  placeholder="Paste your raw answer here. Terminology, definitions, and formulas are preserved..."
                  className="w-full mt-1 p-3 text-xs border border-slate-300 rounded-xl"
                />
              </div>
            )}

            {aiTab === 'combine' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {aiMultiAnswers.map((ans, idx) => (
                  <div key={idx}>
                    <label className="text-xs font-semibold text-slate-700">Answer Source {idx + 1}</label>
                    <textarea
                      rows={4}
                      value={ans}
                      onChange={(e) =>
                        setAiMultiAnswers((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Paste source answer ${idx + 1}...`}
                      className="w-full mt-1 p-2.5 text-xs border border-slate-300 rounded-xl"
                    />
                  </div>
                ))}
              </div>
            )}

            <button
              disabled={aiBusy}
              onClick={runStandaloneAi}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
            >
              {aiBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              Run AI Preview
            </button>

            {aiPreview && (
              <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">
                    Preview ({aiPreview.provider})
                  </span>
                  <button
                    onClick={createProjectFromAiPreview}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                  >
                    <Check className="w-3.5 h-3.5" /> Open in A4 Studio
                  </button>
                </div>
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">
                  {aiPreview.reviewNote}
                </p>
                <textarea
                  rows={10}
                  value={aiPreview.answerFormatted}
                  onChange={(e) => setAiPreview({ ...aiPreview, answerFormatted: e.target.value })}
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-xl bg-white"
                />
              </div>
            )}
          </section>
        )}

        {/* EXPORTED PDFs */}
        {nav === 'pdfs' && (
          <section className="space-y-3">
            <h1 className="text-lg font-bold text-slate-900">Exported PDFs ({pdfExports.length})</h1>
            {pdfExports.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-600">
                No PDFs exported yet. Open a project and click Export PDF.
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {pdfExports.map((ex) => (
                  <div key={ex.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{ex.fileName}</div>
                      <div className="text-xs text-slate-600 break-words">
                        {ex.projectTitle} · {ex.pageCount} pages · {Math.round(ex.fileSize / 1024)} KB ·{' '}
                        {(ex.createdAt || '').slice(0, 16).replace('T', ' ')} UTC
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <a
                        href={`/api/exports/${ex.id}/download?inline=1`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center px-3.5 min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold hover:bg-slate-50"
                      >
                        Preview
                      </a>
                      <a
                        href={`/api/exports/${ex.id}/download`}
                        className="inline-flex items-center justify-center gap-1 px-3.5 min-h-[38px] rounded-lg bg-blue-600 text-white text-xs font-semibold"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* EXPORTED PNGs */}
        {nav === 'pngs' && (
          <section className="space-y-3">
            <h1 className="text-lg font-bold text-slate-900">Exported Ultra-HD PNGs ({pngExports.length})</h1>
            {pngExports.length === 0 ? (
              <div className="p-8 bg-white rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-600">
                No PNG pages rendered yet. Open a project → Export tab → Render PNG Pages (150/300/600 DPI).
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {pngExports.map((ex) => (
                  <div key={ex.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">{ex.fileName}</div>
                      <div className="text-xs text-slate-600">
                        {ex.projectTitle} · {ex.dpi} DPI · {ex.format.toUpperCase()} ·{' '}
                        {Math.round(ex.fileSize / 1024)} KB
                      </div>
                    </div>
                    <a
                      href={`/api/exports/${ex.id}/download`}
                      className="inline-flex items-center justify-center gap-1 px-3.5 min-h-[38px] rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0 w-full sm:w-auto"
                    >
                      <Download className="w-3.5 h-3.5" /> Download
                    </a>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TEMPLATES GALLERY */}
        {nav === 'templates' && (
          <section className="space-y-4">
            <h1 className="text-lg font-bold text-slate-900">Print-Ready A4 Templates</h1>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {initialTemplates.map((tpl) => (
                <div key={tpl.id} className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{tpl.name}</span>
                    </div>
                    <span className="inline-block mt-1 text-[10px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                      {tpl.previewBadge}
                    </span>
                    <p className="text-xs text-slate-600 mt-2">{tpl.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCreateProject(tpl.id)}
                    className="w-full min-h-[40px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                  >
                    Use Template
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SETTINGS */}
        {nav === 'settings' && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-5 max-w-3xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-lg font-bold text-slate-900">Studio &amp; AI Settings</h1>
              <button
                onClick={() => saveSettings(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700">Default Font Size (7–24)</label>
                <input
                  type="number"
                  min={7}
                  max={24}
                  value={settings.defaultFontSize}
                  onChange={(e) => setSettings({ ...settings, defaultFontSize: Number(e.target.value) })}
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Default Font Family</label>
                <select
                  value={settings.defaultFontFamily}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultFontFamily: e.target.value as FontFamilyId })
                  }
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="times">Times New Roman</option>
                  <option value="inter">Inter Sans</option>
                  <option value="georgia">Georgia</option>
                  <option value="arial">Arial</option>
                  <option value="mono">Monospace</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Default Column Count</label>
                <select
                  value={settings.defaultColumns}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultColumns: Number(e.target.value) as 1 | 2 | 3 | 4 })
                  }
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value={1}>1 Column</option>
                  <option value={2}>2 Columns</option>
                  <option value={3}>3 Columns</option>
                  <option value={4}>4 Columns</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">Default PNG DPI</label>
                <select
                  value={settings.defaultDpi}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultDpi: Number(e.target.value) as 150 | 300 | 600 })
                  }
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value={150}>150 DPI</option>
                  <option value={300}>300 DPI (Default Print)</option>
                  <option value={600}>600 DPI (Ultra-HD)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">AI Provider</label>
                <select
                  value={settings.aiProvider}
                  onChange={(e) =>
                    setSettings({ ...settings, aiProvider: e.target.value as AppSettings['aiProvider'] })
                  }
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  <option value="auto">Auto-detect Configured Key</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI / Compatible</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="ollama">Local Ollama</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700">AI Model Override (Optional)</label>
                <input
                  value={settings.aiModel}
                  onChange={(e) => setSettings({ ...settings, aiModel: e.target.value })}
                  placeholder="e.g., gemini-2.5-flash or gpt-4o-mini"
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Server-Side AI API Keys (Stored securely on server)</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    settings.aiApiKeyConfigured
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {settings.aiApiKeyConfigured ? 'Key Configured' : 'No Key Configured'}
                </span>
              </div>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="Set GEMINI_API_KEY (leave blank to keep existing)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="Set OPENAI_API_KEY (leave blank to keep existing)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                placeholder="Set ANTHROPIC_API_KEY (leave blank to keep existing)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => saveSettings(false)}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                Save Settings
              </button>
              <button
                disabled={testingAi}
                onClick={handleTestAiConnection}
                className="px-4 py-2.5 rounded-xl border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold disabled:opacity-50"
              >
                {testingAi ? 'Testing AI...' : 'Test AI Connection'}
              </button>
            </div>

            {aiTestResult && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  aiTestResult.ok
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {aiTestResult.message}
              </div>
            )}

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <div>
                <div className="font-bold text-slate-800">Database Backup & Restore (SQLite)</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Download a transactionally safe backup of all projects, Q&As, templates, and exports, or restore from a `.db` backup.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="/api/database/backup"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" /> Download DB Backup (.db)
                </a>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer hover:bg-slate-100">
                  <Upload className="w-3.5 h-3.5 text-blue-600" /> Restore from Backup
                  <input
                    type="file"
                    accept=".db,.sqlite"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleRestoreDatabase(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          </section>
        )}
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-5 mt-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Apna Micro <span className="text-blue-700">· Bade Answers, Chhote Notes. Apna Micro!</span>
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                AI-powered 1–4 column A4 Micro Notes Studio · Vector PDF &amp; Ultra-HD PNG Export
              </p>
            </div>
            <nav aria-label="Footer links" className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
              <Link href="/features" className="hover:text-blue-700 py-1">
                Features
              </Link>
              <Link href="/about" className="hover:text-blue-700 py-1">
                About
              </Link>
              <Link href="/contact" className="hover:text-blue-700 py-1">
                Contact
              </Link>
            </nav>
          </div>
        </footer>
      </div>

      {/* QUICK ACTION MODAL */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {modalMode === 'create' && 'Create New Micro Notes'}
                {modalMode === 'pdf' && 'Import PDF (Vector or Scanned OCR)'}
                {modalMode === 'images' && 'Import Images (Batch OCR)'}
                {modalMode === 'paste-q' && 'Paste Examination Questions'}
                {modalMode === 'paste-a' && 'Paste Existing Answers / Q&A'}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
                className="p-2 text-slate-600 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm sm:text-xs">
              <div>
                <label className="font-semibold text-slate-700">Project Title</label>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g., PCAC4002 Cloud & Application Development"
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Template</label>
                <select
                  value={newTemplateId}
                  onChange={(e) => setNewTemplateId(e.target.value)}
                  className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                >
                  {initialTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.previewBadge})
                    </option>
                  ))}
                </select>
              </div>

              {modalMode === 'create' && (
                <>
                  <div>
                    <label className="font-semibold text-slate-700">Subject (Optional)</label>
                    <input
                      value={newSubject}
                      onChange={(e) => setNewSubject(e.target.value)}
                      placeholder="e.g., Semester 7 · Engineering"
                      className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl"
                    />
                  </div>
                  <button
                    onClick={() => handleCreateProject()}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                  >
                    Open A4 Studio
                  </button>
                </>
              )}

              {(modalMode === 'pdf' || modalMode === 'images') && (
                <div>
                  <label className="font-semibold text-slate-700">OCR Language (for scanned pages)</label>
                  <select
                    value={ocrLang}
                    onChange={(e) => setOcrLang(e.target.value as 'eng+hin' | 'eng' | 'hin')}
                    className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="eng+hin">English + Hindi (Auto Bilingual)</option>
                    <option value="eng">English Only (Fastest)</option>
                    <option value="hin">Hindi (Devanagari)</option>
                  </select>
                </div>
              )}

              {modalMode === 'pdf' && (
                <label className="block p-6 border-2 border-dashed border-blue-300 rounded-2xl text-center cursor-pointer hover:bg-blue-50/50">
                  <Upload className="w-7 h-7 text-blue-600 mx-auto mb-2" />
                  <div className="font-bold text-slate-800">Click to select a PDF file</div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Supports text question banks and scanned multi-column answer PDFs (up to 50 MB)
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
                <label className="block p-6 border-2 border-dashed border-blue-300 rounded-2xl text-center cursor-pointer hover:bg-blue-50/50">
                  <ImageIcon className="w-7 h-7 text-blue-600 mx-auto mb-2" />
                  <div className="font-bold text-slate-800">Select one or more page images</div>
                  <div className="text-[11px] text-slate-500 mt-1">PNG, JPG, WEBP, TIFF supported</div>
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
                    <label className="font-semibold text-slate-700">Default Marks</label>
                    <select
                      value={defaultMarks}
                      onChange={(e) => setDefaultMarks(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-2 border border-slate-300 rounded-xl bg-white"
                    >
                      {[2, 4, 6, 8, 16].map((m) => (
                        <option key={m} value={m}>
                          {m} Marks
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700">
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
                      className="w-full mt-1 p-3 border border-slate-300 rounded-xl font-mono"
                    />
                  </div>
                  <button
                    onClick={() => handlePasteImport(modalMode === 'paste-q' ? 'questions' : 'qa')}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                  >
                    Parse & Open A4 Studio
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
