'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Check,
  CheckCircle2,
  Columns,
  Copy,
  Download,
  ExternalLink,
  FileImage,
  FilePlus2,
  FileText,
  Grid3X3,
  GripVertical,
  History,
  Image as ImageIcon,
  Italic,
  Layers,
  Loader2,
  Magnet,
  Minus,
  Move,
  Palette,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { A4PagePreview } from '@/components/A4PagePreview';
import { DEFAULT_PAGE_SETTINGS, DEFAULT_TEXT_STYLE } from '@/lib/defaults';
import { paginateProject } from '@/lib/layout/paginator';
import {
  DiagramAttachment,
  FontFamilyId,
  Project,
  ProjectVersion,
  QAEntry,
  TemplateConfig,
} from '@/types/micro-notes';

interface EditorClientProps {
  initialProject: Project;
  initialTemplates: TemplateConfig[];
  initialVersions: ProjectVersion[];
}

type LeftTab = 'qa' | 'pages' | 'templates' | 'versions';
type RightTab = 'typography' | 'position' | 'layout' | 'export';
type MobileSheet = 'none' | 'qa' | 'style' | 'layout' | 'export';
type ZoomPreset = 0.5 | 0.75 | 1 | 1.25 | 1.5 | 'fit-width' | 'fit-page';

const SAMPLE_SVG_BLOCK_DIAGRAM = `<svg viewBox="0 0 260 90" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;border:1px solid #cbd5e1;background:#fff;">
  <rect x="10" y="25" width="60" height="40" rx="4" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
  <text x="40" y="49" font-size="10" text-anchor="middle" fill="#0f172a" font-family="sans-serif">Input</text>
  <line x1="70" y1="45" x2="98" y2="45" stroke="#0f172a" stroke-width="1.5"/>
  <polygon points="98,41 105,45 98,49" fill="#0f172a"/>
  <rect x="105" y="20" width="68" height="50" rx="4" fill="#dbeafe" stroke="#1d4ed8" stroke-width="1.5"/>
  <text x="139" y="49" font-size="10" text-anchor="middle" fill="#0f172a" font-family="sans-serif">Process</text>
  <line x1="173" y1="45" x2="193" y2="45" stroke="#0f172a" stroke-width="1.5"/>
  <polygon points="193,41 200,45 193,49" fill="#0f172a"/>
  <rect x="200" y="25" width="50" height="40" rx="4" fill="#eff6ff" stroke="#1d4ed8" stroke-width="1.5"/>
  <text x="225" y="49" font-size="10" text-anchor="middle" fill="#0f172a" font-family="sans-serif">Output</text>
</svg>`;

export function EditorClient({
  initialProject,
  initialTemplates,
  initialVersions,
}: EditorClientProps) {
  const [project, setProject] = useState<Project>(initialProject);
  const [templates, setTemplates] = useState<TemplateConfig[]>(initialTemplates);
  const [versions, setVersions] = useState<ProjectVersion[]>(initialVersions);
  const [history, setHistory] = useState<Project[]>([initialProject]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [leftTab, setLeftTab] = useState<LeftTab>('qa');
  const [rightTab, setRightTab] = useState<RightTab>('typography');
  const [mobileSheet, setMobileSheet] = useState<MobileSheet>('none');
  const [mobileSheetTall, setMobileSheetTall] = useState(false);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(
    initialProject.entries?.[0]?.id ?? null
  );
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  const [zoomPreset, setZoomPreset] = useState<ZoomPreset>('fit-width');
  const [containerSize, setContainerSize] = useState({ width: 820, height: 700 });
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);

  const [activePageNum, setActivePageNum] = useState(1);
  const [showAllPages, setShowAllPages] = useState(false);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [autoSaveActive, setAutoSaveActive] = useState(false);
  const [draggingEntryId, setDraggingEntryId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // AI Combine Modal state
  const [combineEntryId, setCombineEntryId] = useState<string | null>(null);
  const [combineInputs, setCombineInputs] = useState<string[]>(['', '', '', '']);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);

  // Export state
  const [exportDpi, setExportDpi] = useState<150 | 300 | 600>(300);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [lastPdfExport, setLastPdfExport] = useState<{
    exportId: string;
    fileName: string;
    pageCount: number;
    downloadUrl: string;
    previewUrl: string;
    uniqueFonts: string[];
  } | null>(null);
  const [lastPngExport, setLastPngExport] = useState<{
    dpi: number;
    pageCount: number;
    pages: Array<{ pageNumber: number; fileName: string; widthPx: number; heightPx: number; downloadUrl: string }>;
    zipDownloadUrl: string | null;
    bundleZipDownloadUrl?: string | null;
  } | null>(null);
  const [pdfModalUrl, setPdfModalUrl] = useState<string | null>(null);

  // Custom template modal
  const [newTplName, setNewTplName] = useState('');

  // Keyboard accessibility: Escape closes active modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCombineEntryId(null);
        setPdfModalUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Measure center canvas container for Fit-Width / Fit-Page
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        setContainerSize({ width: e.contentRect.width, height: e.contentRect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const computedZoom = useMemo(() => {
    if (typeof zoomPreset === 'number') return zoomPreset;
    const a4W = 793.7;
    const a4H = 1122.5;
    const pad = containerSize.width < 640 ? 16 : 32;
    if (zoomPreset === 'fit-width') {
      return Math.max(0.25, Math.min(1.5, (containerSize.width - pad) / a4W));
    }
    const zW = (containerSize.width - pad) / a4W;
    const zH = (containerSize.height - pad) / a4H;
    return Math.max(0.25, Math.min(1.5, Math.min(zW, zH)));
  }, [zoomPreset, containerSize]);

  const stepZoom = (delta: number) => {
    const base = typeof zoomPreset === 'number' ? zoomPreset : Number(computedZoom.toFixed(2));
    const next = Math.max(0.35, Math.min(1.75, Math.round((base + delta) * 20) / 20));
    setZoomPreset(next as ZoomPreset);
  };

  const layout = useMemo(() => paginateProject(project), [project]);

  useEffect(() => {
    if (activePageNum > layout.totalPages) {
      setActivePageNum(layout.totalPages);
    }
  }, [layout.totalPages, activePageNum]);

  const commitProject = useCallback(
    (updater: (prev: Project) => Project, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setHistory((h) => {
            const sliced = h.slice(0, historyIdx + 1);
            const updated = [...sliced, next].slice(-50);
            setHistoryIdx(updated.length - 1);
            return updated;
          });
        }
        return next;
      });
      setDirty(true);
    },
    [historyIdx]
  );

  const handleUndo = () => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setProject(history[nextIdx]);
    setDirty(true);
  };

  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setProject(history[nextIdx]);
    setDirty(true);
  };

  const saveProjectToServer = useCallback(async (overrideProject?: Project, isAuto = false): Promise<Project | null> => {
    const target = overrideProject ?? project;
    setSaving(true);
    if (isAuto) setAutoSaveActive(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/projects/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: target.title,
          subject: target.subject,
          templateId: target.templateId,
          pageSettings: target.pageSettings,
          textStyle: target.textStyle,
          entries: target.entries ?? [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      setDirty(false);
      if (!isAuto) {
        setStatusMsg('Saved to database');
        setTimeout(() => setStatusMsg(null), 2500);
      }
      return data.project as Project;
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Save failed');
      return null;
    } finally {
      setSaving(false);
      setAutoSaveActive(false);
    }
  }, [project]);

  // Automatic debounced saving (2.5s after edit)
  useEffect(() => {
    if (!dirty || saving || exportBusy) return;
    const timer = setTimeout(() => {
      void saveProjectToServer(project, true);
    }, 2500);
    return () => clearTimeout(timer);
  }, [dirty, saving, exportBusy, project, saveProjectToServer]);

  const saveVersionSnapshot = async () => {
    await saveProjectToServer();
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'save_version',
        note: `Snapshot (${(project.entries ?? []).length} Qs, ${layout.totalPages} pages)`,
      }),
    });
    const data = await res.json();
    if (res.ok && data.versions) {
      setVersions(data.versions);
      setStatusMsg('Version snapshot saved');
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const restoreVersion = async (versionId: string) => {
    const res = await fetch(`/api/projects/${project.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'restore_version', versionId }),
    });
    const data = await res.json();
    if (res.ok && data.project) {
      commitProject(() => data.project);
      setVersions(data.versions ?? versions);
      setDirty(false);
      setStatusMsg('Version restored');
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const entries = project.entries ?? [];
  const selectedEntry = entries.find((e) => e.id === selectedEntryId) ?? null;

  const updateEntry = (entryId: string, patch: Partial<QAEntry>) => {
    commitProject((prev) => ({
      ...prev,
      entries: (prev.entries ?? []).map((e) =>
        e.id === entryId ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e
      ),
    }));
  };

  const addEntry = () => {
    const now = new Date().toISOString();
    const nextNum = entries.length + 1;
    const newEntry: QAEntry = {
      id: uuidv4(),
      projectId: project.id,
      positionOrder: entries.length,
      moduleName: '',
      questionNumber: `Q${nextNum}`,
      title: 'NEW TOPIC',
      questionText: 'Enter examination question here...',
      marks: 8,
      answerRaw: '',
      answerFormatted: '',
      sourceType: 'manual',
      aiStatus: 'none',
      needsReview: false,
      reviewNote: '',
      styleOverrides: {},
      diagrams: [],
      createdAt: now,
      updatedAt: now,
    };
    commitProject((prev) => ({
      ...prev,
      entries: [...(prev.entries ?? []), newEntry],
    }));
    setSelectedEntryId(newEntry.id);
    setEditingEntryId(newEntry.id);
  };

  const duplicateEntry = (entryId: string) => {
    const idx = entries.findIndex((e) => e.id === entryId);
    if (idx < 0) return;
    const src = entries[idx];
    const copy: QAEntry = {
      ...src,
      id: uuidv4(),
      questionNumber: `${src.questionNumber}b`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    commitProject((prev) => {
      const list = [...(prev.entries ?? [])];
      list.splice(idx + 1, 0, copy);
      return { ...prev, entries: list };
    });
    setSelectedEntryId(copy.id);
  };

  const deleteEntry = (entryId: string) => {
    commitProject((prev) => ({
      ...prev,
      entries: (prev.entries ?? []).filter((e) => e.id !== entryId),
    }));
    if (selectedEntryId === entryId) setSelectedEntryId(null);
    if (editingEntryId === entryId) setEditingEntryId(null);
  };

  const moveEntry = (entryId: string, dir: -1 | 1) => {
    const idx = entries.findIndex((e) => e.id === entryId);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= entries.length) return;
    commitProject((prev) => {
      const list = [...(prev.entries ?? [])];
      const [item] = list.splice(idx, 1);
      list.splice(target, 0, item);
      return { ...prev, entries: list };
    });
  };

  // AI Mode A: Space-Aware Question -> Micro-Answer
  const handleAiGenerate = async (entry: QAEntry) => {
    setAiBusyId(entry.id);
    setErrorMsg(null);
    try {
      if (dirty) {
        await saveProjectToServer(project, true);
      }
      const res = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: entry.questionText,
          marks: entry.marks,
          subject: project.subject,
          includeDiagramSuggestion: true,
          projectId: project.id,
          entryId: entry.id,
          spaceAware: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI generation failed');
      updateEntry(entry.id, {
        answerFormatted: data.answerFormatted,
        answerRaw: entry.answerRaw || data.answerFormatted,
        sourceType: 'ai_generated',
        aiStatus: 'generated',
        needsReview: Boolean(data.needsReview ?? true),
        reviewNote: data.diagramSuggestion?.suggested
          ? `${data.reviewNote} | Suggested Diagram: ${data.diagramSuggestion.title}`
          : data.reviewNote,
      });
      if (data.spaceFit?.spaceWarning) {
        setErrorMsg(data.spaceFit.spaceWarning);
      } else {
        setStatusMsg(
          data.spaceFit
            ? `Generated & fitted (${data.spaceFit.measuredHeightPx}/${data.spaceFit.columnHeightPx}px via ${data.provider})`
            : `Generated ${entry.marks}-mark answer via ${data.provider}`
        );
        setTimeout(() => setStatusMsg(null), 3500);
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'AI generation failed');
    } finally {
      setAiBusyId(null);
    }
  };

  // AI Mode B: Existing Answer -> Micro Notes
  const handleAiConvert = async (entry: QAEntry) => {
    const source = entry.answerRaw || entry.answerFormatted;
    if (!source.trim()) {
      setErrorMsg('Enter an existing answer first before converting to Micro Notes.');
      return;
    }
    setAiBusyId(entry.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: entry.questionText,
          existingAnswer: source,
          marks: entry.marks,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Conversion failed');
      updateEntry(entry.id, {
        answerFormatted: data.answerFormatted,
        aiStatus: 'converted',
        reviewNote: data.reviewNote,
      });
      setStatusMsg(`Formatted into Micro Notes (${data.provider})`);
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Conversion failed');
    } finally {
      setAiBusyId(null);
    }
  };

  // AI Mode C: Combine Multiple Answers
  const handleAiCombineSubmit = async () => {
    if (!combineEntryId) return;
    const entry = entries.find((e) => e.id === combineEntryId);
    if (!entry) return;
    const nonEmpty = combineInputs.map((s) => s.trim()).filter(Boolean);
    if (nonEmpty.length < 2) {
      setErrorMsg('Provide at least 2 answers to combine.');
      return;
    }
    setAiBusyId(entry.id);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/combine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionText: entry.questionText,
          answers: nonEmpty,
          marks: entry.marks,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Combine failed');
      updateEntry(entry.id, {
        answerRaw: nonEmpty.join('\n\n---\n\n'),
        answerFormatted: data.answerFormatted,
        sourceType: 'ai_combined',
        aiStatus: 'combined',
        needsReview: false,
        reviewNote: data.reviewNote,
      });
      setCombineEntryId(null);
      setStatusMsg(data.reviewNote);
      setTimeout(() => setStatusMsg(null), 4000);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Combine failed');
    } finally {
      setAiBusyId(null);
    }
  };

  const handleDiagramUpload = async (entryId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('projectId', project.id);
    const res = await fetch('/api/assets', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error || 'Diagram upload failed');
      return;
    }
    const entry = entries.find((e) => e.id === entryId);
    if (!entry) return;
    const newDiag: DiagramAttachment = {
      id: uuidv4(),
      type: 'image',
      url: data.url,
      caption: file.name.replace(/\.[^.]+$/, ''),
      widthPercent: 88,
      align: 'center',
      offsetX: 0,
      offsetY: 0,
    };
    updateEntry(entryId, { diagrams: [...(entry.diagrams ?? []), newDiag] });
  };

  const insertSampleDiagram = (entryId: string) => {
    const entry = entries.find((e) => e.id === entryId);
    if (!entry) return;
    const newDiag: DiagramAttachment = {
      id: uuidv4(),
      type: 'svg',
      svgMarkup: SAMPLE_SVG_BLOCK_DIAGRAM,
      caption: 'Fig: Block Diagram',
      widthPercent: 92,
      align: 'center',
      offsetX: 0,
      offsetY: 0,
      aspectRatio: 2.8,
    };
    updateEntry(entryId, { diagrams: [...(entry.diagrams ?? []), newDiag] });
  };

  const applyTemplate = (tpl: TemplateConfig) => {
    commitProject((prev) => ({
      ...prev,
      templateId: tpl.id,
      pageSettings: { ...prev.pageSettings, ...tpl.pageSettings },
      textStyle: { ...prev.textStyle, ...tpl.textStyle },
    }));
    setStatusMsg(`Applied template: ${tpl.name}`);
    setTimeout(() => setStatusMsg(null), 2500);
  };

  const saveCurrentAsTemplate = async () => {
    if (!newTplName.trim()) return;
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newTplName.trim(),
        description: `${project.pageSettings.columns} columns · ${project.textStyle.fontSize}pt`,
        pageSettings: project.pageSettings,
        textStyle: project.textStyle,
      }),
    });
    const data = await res.json();
    if (res.ok && data.template) {
      setTemplates((prev) => [data.template, ...prev]);
      setNewTplName('');
      setStatusMsg('Saved custom template');
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleExportPdf = async (openPreviewModal = false) => {
    setExportBusy('Generating genuine vector A4 PDF...');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/export/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          projectPatch: {
            title: project.title,
            subject: project.subject,
            templateId: project.templateId,
            pageSettings: project.pageSettings,
            textStyle: project.textStyle,
            entries: project.entries ?? [],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PDF export failed');
      setDirty(false);
      setLastPdfExport({
        exportId: data.exportId,
        fileName: data.fileName,
        pageCount: data.pageCount,
        downloadUrl: data.downloadUrl,
        previewUrl: data.previewUrl,
        uniqueFonts: data.inspection?.uniqueFonts ?? [],
      });
      if (openPreviewModal) {
        setPdfModalUrl(data.previewUrl);
      } else {
        const a = document.createElement('a');
        a.href = data.downloadUrl;
        a.download = data.fileName;
        a.click();
      }
      setStatusMsg(`PDF ready (${data.pageCount} A4 pages)`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF export failed');
    } finally {
      setExportBusy(null);
    }
  };

  const handleExportPng = async () => {
    setExportBusy(`Rendering Ultra-HD PNG pages at ${exportDpi} DPI...`);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/export/png', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          dpi: exportDpi,
          includeZip: true,
          projectPatch: {
            title: project.title,
            subject: project.subject,
            templateId: project.templateId,
            pageSettings: project.pageSettings,
            textStyle: project.textStyle,
            entries: project.entries ?? [],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PNG export failed');
      setDirty(false);
      setLastPngExport(data);
      setStatusMsg(`Rendered ${data.pageCount} PNG pages at ${exportDpi} DPI`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PNG export failed');
    } finally {
      setExportBusy(null);
    }
  };

  const handleSharePdf = async () => {
    const url = lastPdfExport?.previewUrl;
    if (!url) {
      await handleExportPdf(true);
      return;
    }
    const absUrl = `${window.location.origin}${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: project.title, url: absUrl });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await navigator.clipboard?.writeText(absUrl);
    setStatusMsg('PDF link copied to clipboard');
    setTimeout(() => setStatusMsg(null), 2500);
  };

  const handleImportInsideEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExportBusy('Extracting content from PDF...');
    setErrorMsg(null);
    try {
      await saveProjectToServer();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('projectId', project.id);
      const res = await fetch('/api/import/pdf', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      commitProject(() => data.project);
      setDirty(false);
      setStatusMsg(`Imported ${data.extractedCount} items from ${file.name}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'PDF import failed');
    } finally {
      setExportBusy(null);
      e.target.value = '';
    }
  };

  // --- Shared Panel Renderers ---
  const renderLeftPanelContent = () => {
    if (leftTab === 'qa') {
      return (
        <div className="flex flex-col h-full">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
            <button
              onClick={addEntry}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Add Question
            </button>
            <label className="inline-flex items-center gap-1 px-2.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-blue-600" /> PDF
              <input type="file" accept=".pdf" className="hidden" onChange={handleImportInsideEditor} />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {entries.length === 0 && (
              <div className="text-center py-8 px-4 border border-dashed border-slate-300 rounded-xl bg-white">
                <p className="text-sm font-medium text-slate-700">No questions yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Add a question manually or import a PDF question bank.
                </p>
              </div>
            )}

            {entries.map((entry, idx) => {
              const isSelected = selectedEntryId === entry.id;
              const isEditing = editingEntryId === entry.id;
              const isBusy = aiBusyId === entry.id;
              const isHiddenOverflow = layout.hiddenEntries.some((h) => h.id === entry.id);
              const isColOverflow = layout.overflowWarnings.some((w) => w.entryId === entry.id);

              return (
                <div
                  key={entry.id}
                  draggable
                  onDragStart={() => setDraggingEntryId(entry.id)}
                  onDragOver={(ev) => ev.preventDefault()}
                  onDrop={() => {
                    if (!draggingEntryId || draggingEntryId === entry.id) return;
                    const fromIdx = entries.findIndex((x) => x.id === draggingEntryId);
                    const toIdx = entries.findIndex((x) => x.id === entry.id);
                    if (fromIdx >= 0 && toIdx >= 0) {
                      commitProject((prev) => {
                        const list = [...(prev.entries ?? [])];
                        const [moved] = list.splice(fromIdx, 1);
                        list.splice(toIdx, 0, moved);
                        return { ...prev, entries: list };
                      });
                    }
                    setDraggingEntryId(null);
                  }}
                  onClick={() => setSelectedEntryId(entry.id)}
                  className={`rounded-xl border transition-all bg-white ${
                    isSelected
                      ? 'border-blue-600 ring-2 ring-blue-100'
                      : entry.needsReview
                        ? 'border-amber-400 bg-amber-50/30 hover:border-amber-500'
                        : 'border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="p-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <GripVertical className="w-3.5 h-3.5 text-slate-300 cursor-grab shrink-0" />
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-bold">
                          {entry.questionNumber || `Q${idx + 1}`}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                          {entry.marks} Marks
                        </span>
                        {entry.ocrConfidence !== null && entry.ocrConfidence !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              entry.ocrConfidence < 82
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            OCR {entry.ocrConfidence}%
                          </span>
                        )}
                        {entry.aiStatus === 'generated' && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">
                            AI Generated
                          </span>
                        )}
                        {entry.needsReview && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            Needs Review
                          </span>
                        )}
                        {isHiddenOverflow && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-semibold">
                            Hidden (Capacity)
                          </span>
                        )}
                        {isColOverflow && (
                          <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-semibold">
                            Exceeds Column
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold text-slate-900 mt-1 line-clamp-2">
                        {entry.questionText || 'Untitled question'}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        title="Move Up"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          moveEntry(entry.id, -1);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Move Down"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          moveEntry(entry.id, 1);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Duplicate"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          duplicateEntry(entry.id);
                        }}
                        className="p-1 text-slate-400 hover:text-blue-600 rounded"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Delete"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          deleteEntry(entry.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick action bar */}
                  <div className="px-2.5 pb-2 flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setEditingEntryId(isEditing ? null : entry.id);
                      }}
                      className="text-[11px] font-semibold px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      {isEditing ? 'Close Editor' : 'Edit Q&A'}
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleAiGenerate(entry);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 disabled:opacity-50"
                    >
                      {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      AI Answer
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleAiConvert(entry);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 disabled:opacity-50"
                    >
                      <Wand2 className="w-3 h-3" /> Format
                    </button>
                    <button
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setCombineInputs([
                          entry.answerRaw || entry.answerFormatted || '',
                          '',
                          '',
                          '',
                        ]);
                        setCombineEntryId(entry.id);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded bg-purple-50 hover:bg-purple-100 text-purple-700"
                    >
                      <Layers className="w-3 h-3" /> Combine
                    </button>
                  </div>

                  {isEditing && (
                    <div
                      onClick={(ev) => ev.stopPropagation()}
                      className="border-t border-slate-200 p-2.5 space-y-2.5 bg-slate-50/70 rounded-b-xl"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">Q. No.</label>
                          <input
                            value={entry.questionNumber}
                            onChange={(e) => updateEntry(entry.id, { questionNumber: e.target.value })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-slate-300 rounded bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">Marks</label>
                          <select
                            value={entry.marks}
                            onChange={(e) => updateEntry(entry.id, { marks: Number(e.target.value) })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-slate-300 rounded bg-white"
                          >
                            {[2, 4, 6, 8, 10, 12, 16, 25].map((m) => (
                              <option key={m} value={m}>
                                {m} Marks
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">Module</label>
                          <input
                            value={entry.moduleName}
                            placeholder="Optional"
                            onChange={(e) => updateEntry(entry.id, { moduleName: e.target.value })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-slate-300 rounded bg-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">Heading / Topic Title</label>
                        <input
                          value={entry.title}
                          onChange={(e) => updateEntry(entry.id, { title: e.target.value })}
                          className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-slate-300 rounded bg-white font-semibold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">Question Text</label>
                        <textarea
                          rows={2}
                          value={entry.questionText}
                          onChange={(e) => updateEntry(entry.id, { questionText: e.target.value })}
                          className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-slate-300 rounded bg-white"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] sm:text-[10px] font-semibold text-slate-600">
                            Formatted Micro Notes Answer
                          </label>
                          {entry.needsReview && (
                            <button
                              type="button"
                              onClick={() => updateEntry(entry.id, { needsReview: false, aiStatus: 'approved' })}
                              className="inline-flex items-center gap-1 text-[11px] sm:text-[10px] font-semibold text-emerald-700 hover:underline"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </button>
                          )}
                        </div>
                        <textarea
                          rows={7}
                          value={entry.answerFormatted}
                          onChange={(e) => updateEntry(entry.id, { answerFormatted: e.target.value })}
                          placeholder="1. Introduction&#10;Enter structured answer..."
                          className="w-full px-2.5 py-1.5 text-sm sm:text-xs font-mono border border-slate-300 rounded bg-white leading-relaxed"
                        />
                        {entry.reviewNote && (
                          <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1">
                            {entry.reviewNote}
                          </p>
                        )}
                      </div>

                      {/* Diagrams section */}
                      <div className="pt-1 border-t border-slate-200">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-semibold text-slate-600 uppercase">
                            Diagrams & Images ({entry.diagrams?.length ?? 0})
                          </span>
                          <div className="flex gap-1.5">
                            <label className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-1 rounded bg-white border border-slate-300 cursor-pointer hover:bg-slate-50">
                              <ImageIcon className="w-3 h-3 text-blue-600" /> Upload
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(ev) => {
                                  const f = ev.target.files?.[0];
                                  if (f) handleDiagramUpload(entry.id, f);
                                  ev.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              onClick={() => insertSampleDiagram(entry.id)}
                              className="text-[10px] font-semibold px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-50"
                            >
                              + Block SVG
                            </button>
                          </div>
                        </div>

                        {(entry.diagrams ?? []).map((d) => (
                          <div key={d.id} className="p-2 bg-white border border-slate-200 rounded mb-1.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <input
                                value={d.caption}
                                placeholder="Figure caption"
                                onChange={(e) =>
                                  updateEntry(entry.id, {
                                    diagrams: entry.diagrams.map((x) =>
                                      x.id === d.id ? { ...x, caption: e.target.value } : x
                                    ),
                                  })
                                }
                                className="flex-1 text-[11px] px-1.5 py-0.5 border border-slate-200 rounded"
                              />
                              <button
                                onClick={() =>
                                  updateEntry(entry.id, {
                                    diagrams: entry.diagrams.filter((x) => x.id !== d.id),
                                  })
                                }
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            <div className="flex items-center gap-2 text-[10px]">
                              <span>Width: {d.widthPercent}%</span>
                              <input
                                type="range"
                                min={30}
                                max={100}
                                value={d.widthPercent}
                                onChange={(e) =>
                                  updateEntry(entry.id, {
                                    diagrams: entry.diagrams.map((x) =>
                                      x.id === d.id ? { ...x, widthPercent: Number(e.target.value) } : x
                                    ),
                                  })
                                }
                                className="flex-1"
                              />
                              <select
                                value={d.align}
                                onChange={(e) =>
                                  updateEntry(entry.id, {
                                    diagrams: entry.diagrams.map((x) =>
                                      x.id === d.id
                                        ? { ...x, align: e.target.value as 'left' | 'center' | 'right' }
                                        : x
                                    ),
                                  })
                                }
                                className="border border-slate-200 rounded px-1 py-0.5"
                              >
                                <option value="left">Left</option>
                                <option value="center">Center</option>
                                <option value="right">Right</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (leftTab === 'pages') {
      return (
        <div className="p-3 space-y-2 overflow-y-auto h-full">
          <div className="text-xs font-semibold text-slate-600 mb-2">
            Document Pages ({layout.totalPages} A4 Pages)
          </div>
          {layout.pages.map((p) => {
            const qNums = Array.from(
              new Set(p.columns.flatMap((c) => c.blocks.map((b) => b.questionNumber)).filter(Boolean))
            );
            return (
              <button
                key={p.pageNumber}
                onClick={() => {
                  setActivePageNum(p.pageNumber);
                  setShowAllPages(false);
                }}
                className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                  activePageNum === p.pageNumber && !showAllPages
                    ? 'border-blue-600 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">Page {p.pageNumber}</span>
                  <span className="text-[10px] font-medium text-slate-500">
                    {p.columns.length} cols
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 mt-1 truncate">
                  {qNums.length > 0 ? qNums.join(', ') : 'Empty page'}
                </div>
              </button>
            );
          })}
        </div>
      );
    }

    if (leftTab === 'templates') {
      return (
        <div className="p-3 space-y-3 overflow-y-auto h-full">
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-2.5 space-y-2">
            <div className="text-[11px] font-bold text-blue-900">Save Current Layout as Template</div>
            <div className="flex gap-1.5">
              <input
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="Template name..."
                className="flex-1 text-xs px-2 py-1.5 rounded-lg border border-blue-200 bg-white"
              />
              <button
                onClick={saveCurrentAsTemplate}
                className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                Save
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {templates.map((tpl) => {
              const active = project.templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  onClick={() => applyTemplate(tpl)}
                  className={`w-full text-left p-3 rounded-xl border transition-all bg-white ${
                    active ? 'border-blue-600 ring-2 ring-blue-100' : 'border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{tpl.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold shrink-0">
                      {tpl.previewBadge}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">{tpl.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div className="p-3 space-y-2.5 overflow-y-auto h-full">
        <button
          onClick={saveVersionSnapshot}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
        >
          <History className="w-3.5 h-3.5" /> Save Version Snapshot
        </button>
        {versions.length === 0 ? (
          <p className="text-xs text-slate-500 text-center py-6">No saved snapshots yet.</p>
        ) : (
          versions.map((v) => (
            <div key={v.id} className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">v{v.versionNumber}</span>
                <button
                  onClick={() => restoreVersion(v.id)}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Restore
                </button>
              </div>
              <p className="text-[11px] text-slate-600">{v.note}</p>
              <p className="text-[10px] text-slate-400">
                {(v.createdAt || '').slice(0, 16).replace('T', ' ')} UTC
              </p>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderRightPanelContent = () => {
    const ts = project.textStyle;
    const ps = project.pageSettings;

    if (rightTab === 'typography') {
      const currentSize = selectedEntry?.styleOverrides?.fontSize ?? ts.fontSize;
      const setFontSize = (nextSize: number) => {
        const clamped = Math.min(24, Math.max(7, nextSize));
        commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, fontSize: clamped } }));
      };

      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          {/* Font Size (Initial Default: 13) */}
          <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Text Size: <span className="text-blue-700">{currentSize} pt</span>
              </span>
              <button
                onClick={() => setFontSize(DEFAULT_TEXT_STYLE.fontSize)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                <RotateCcw className="w-3 h-3" /> Reset ({DEFAULT_TEXT_STYLE.fontSize})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                aria-label="Decrease font size"
                onClick={() => setFontSize(Math.max(ps.minFontSizePt ?? 7, ts.fontSize - 1))}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={ps.minFontSizePt ?? 7}
                max={24}
                step={0.5}
                value={ts.fontSize}
                onChange={(e) => setFontSize(Math.max(ps.minFontSizePt ?? 7, Number(e.target.value)))}
                className="flex-1 accent-blue-600"
              />
              <button
                aria-label="Increase font size"
                onClick={() => setFontSize(ts.fontSize + 1)}
                className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={ps.minFontSizePt ?? 7}
                max={24}
                step={0.5}
                value={ts.fontSize}
                onChange={(e) => setFontSize(Math.max(ps.minFontSizePt ?? 7, Number(e.target.value)))}
                className="w-14 px-1.5 py-1 text-xs text-center border border-slate-300 rounded-lg bg-white font-semibold"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[7, 8, 9, 10, 11, 12, 13, 15, 18, 24].map((sz) => (
                <button
                  key={sz}
                  onClick={() => setFontSize(Math.max(ps.minFontSizePt ?? 7, sz))}
                  className={`px-2 py-0.5 text-[11px] rounded font-semibold ${
                    ts.fontSize === sz
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Font Family & Decoration */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-slate-600 uppercase">Font Family</label>
            <select
              value={ts.fontFamily}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  textStyle: { ...p.textStyle, fontFamily: e.target.value as FontFamilyId },
                }))
              }
              className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="times">Times New Roman (Classic Print)</option>
              <option value="inter">Inter / Clean Sans</option>
              <option value="georgia">Georgia (Academic Serif)</option>
              <option value="arial">Arial / Helvetica</option>
              <option value="mono">Monospace (Formulas / Code)</option>
            </select>

            <div className="grid grid-cols-6 gap-1 pt-1">
              <button
                title="Bold"
                onClick={() => commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, bold: !ts.bold } }))}
                className={`p-2 rounded-lg border flex justify-center ${
                  ts.bold ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                title="Italic"
                onClick={() => commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, italic: !ts.italic } }))}
                className={`p-2 rounded-lg border flex justify-center ${
                  ts.italic ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                title="Underline"
                onClick={() =>
                  commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, underline: !ts.underline } }))
                }
                className={`p-2 rounded-lg border flex justify-center ${
                  ts.underline ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-300'
                }`}
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              {(['left', 'justify', 'center'] as const).map((al) => (
                <button
                  key={al}
                  onClick={() => commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, textAlign: al } }))}
                  className={`py-1.5 text-[10px] font-bold uppercase rounded-lg border ${
                    ts.textAlign === al
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white border-slate-300 text-slate-700'
                  }`}
                >
                  {al.slice(0, 4)}
                </button>
              ))}
            </div>
          </div>

          {/* Spacing Controls */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <label className="text-[11px] font-bold text-slate-600 uppercase">Spacing & Heading</label>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Heading Size</span>
                <span className="font-semibold">{ts.headingSize} pt</span>
              </div>
              <input
                type="range"
                min={8}
                max={28}
                step={0.5}
                value={ts.headingSize}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, headingSize: Number(e.target.value) },
                  }))
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Line Spacing</span>
                <span className="font-semibold">{ts.lineHeight.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={1.08}
                max={2.0}
                step={0.04}
                value={ts.lineHeight}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, lineHeight: Number(e.target.value) },
                  }))
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Letter Spacing</span>
                <span className="font-semibold">{ts.letterSpacing} px</span>
              </div>
              <input
                type="range"
                min={-0.5}
                max={3}
                step={0.25}
                value={ts.letterSpacing}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, letterSpacing: Number(e.target.value) },
                  }))
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Paragraph Spacing</span>
                <span className="font-semibold">{ts.paragraphSpacing} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={14}
                step={1}
                value={ts.paragraphSpacing}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, paragraphSpacing: Number(e.target.value) },
                  }))
                }
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          {/* Color Controls */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600 uppercase flex items-center gap-1">
                <Palette className="w-3.5 h-3.5 text-blue-600" /> Colors
              </label>
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={ps.printMonochrome}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, printMonochrome: e.target.checked },
                    }))
                  }
                />
                Print B&W
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs flex items-center justify-between p-2 border border-slate-200 rounded-lg bg-white">
                <span>Text</span>
                <input
                  type="color"
                  value={ts.textColor}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, printMonochrome: false },
                      textStyle: { ...p.textStyle, textColor: e.target.value },
                    }))
                  }
                  className="w-6 h-6 rounded cursor-pointer"
                />
              </label>
              <label className="text-xs flex items-center justify-between p-2 border border-slate-200 rounded-lg bg-white">
                <span>Accent</span>
                <input
                  type="color"
                  value={ps.accentColor}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, printMonochrome: false, accentColor: e.target.value },
                    }))
                  }
                  className="w-6 h-6 rounded cursor-pointer"
                />
              </label>
            </div>
          </div>
        </div>
      );
    }

    if (rightTab === 'position') {
      const ov = selectedEntry?.styleOverrides ?? {};
      const pad = ov.paddingPx ?? ts.paddingPx;
      const mar = ov.marginPx ?? ts.marginPx;
      const ox = ov.offsetX ?? ts.offsetX;
      const oy = ov.offsetY ?? ts.offsetY;

      const updateTarget = (patch: Partial<typeof ts>) => {
        if (selectedEntry) {
          updateEntry(selectedEntry.id, {
            styleOverrides: { ...selectedEntry.styleOverrides, ...patch },
          });
        } else {
          commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, ...patch } }));
        }
      };

      const step = ps.snapToGrid ? 4 : 1;

      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs">
            <div className="font-bold text-blue-900">
              {selectedEntry
                ? `Selected Block: ${selectedEntry.questionNumber}`
                : 'Global Block Position & Padding'}
            </div>
            <p className="text-[11px] text-blue-700 mt-0.5">
              Click any question on the A4 page to customize its individual size, padding, color, or position.
            </p>
            {selectedEntry && (
              <button
                onClick={() => updateEntry(selectedEntry.id, { styleOverrides: {} })}
                className="mt-1.5 text-[11px] font-semibold text-blue-700 hover:underline"
              >
                Reset Block Overrides
              </button>
            )}
          </div>

          {selectedEntry && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-semibold">Block Font Size</span>
                <span>{ov.fontSize ?? ts.fontSize} pt</span>
              </div>
              <input
                type="range"
                min={7}
                max={24}
                step={0.5}
                value={ov.fontSize ?? ts.fontSize}
                onChange={(e) => updateTarget({ fontSize: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
          )}

          {/* Padding & Margin */}
          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold">Padding</span>
                <span>{pad} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                value={pad}
                onChange={(e) => updateTarget({ paddingPx: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold">Block Margin</span>
                <span>{mar} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                value={mar}
                onChange={(e) => updateTarget({ marginPx: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          {/* Relative Position / Nudge */}
          <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1">
                <Move className="w-3.5 h-3.5 text-blue-600" /> Position & Relative Offset
              </span>
              <button
                onClick={() => updateTarget({ offsetX: 0, offsetY: 0 })}
                className="text-[11px] font-semibold text-blue-600 hover:underline"
              >
                Center (0, 0)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 max-w-[160px] mx-auto">
              <div />
              <button
                onClick={() => updateTarget({ offsetY: oy - step })}
                className="p-2 rounded-lg border border-slate-300 hover:bg-blue-50 flex justify-center"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <div />
              <button
                onClick={() => updateTarget({ offsetX: ox - step })}
                className="p-2 rounded-lg border border-slate-300 hover:bg-blue-50 text-xs font-bold"
              >
                ←
              </button>
              <div className="p-2 text-center text-[10px] font-mono bg-slate-100 rounded-lg">
                {ox},{oy}
              </div>
              <button
                onClick={() => updateTarget({ offsetX: ox + step })}
                className="p-2 rounded-lg border border-slate-300 hover:bg-blue-50 text-xs font-bold"
              >
                →
              </button>
              <div />
              <button
                onClick={() => updateTarget({ offsetY: oy + step })}
                className="p-2 rounded-lg border border-slate-300 hover:bg-blue-50 flex justify-center"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <div />
            </div>
          </div>
        </div>
      );
    }

    if (rightTab === 'layout') {
      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          {/* Distribution Mode */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-600 uppercase block">
              Page Distribution Mode
            </label>
            <select
              value={ps.layoutMode || 'strict-single-page'}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: {
                    ...p.pageSettings,
                    layoutMode: e.target.value as 'strict-single-page' | 'multi-page' | 'flow',
                  },
                }))
              }
              className="w-full px-2.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
            >
              <option value="strict-single-page">Strict Single-Page 4-Col (Default)</option>
              <option value="multi-page">Multi-Page Atomic (No Question Split)</option>
              <option value="flow">Continuous Flow (Split Long Q&As)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-600 uppercase block mb-2">
              A4 Columns ({ps.columns})
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {([1, 2, 3, 4] as const).map((cols) => (
                <button
                  key={cols}
                  onClick={() =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, columns: cols },
                    }))
                  }
                  className={`py-2 rounded-xl border text-xs font-bold ${
                    ps.columns === cols
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-blue-400'
                  }`}
                >
                  {cols} Col
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex justify-between text-xs">
              <span>Column Gap</span>
              <span className="font-semibold">{ps.columnGapMm} mm</span>
            </div>
            <input
              type="range"
              min={1}
              max={12}
              step={0.5}
              value={ps.columnGapMm}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: { ...p.pageSettings, columnGapMm: Number(e.target.value) },
                }))
              }
              className="w-full accent-blue-600"
            />

            <div className="flex justify-between text-xs">
              <span>Min Readable Font Size</span>
              <span className="font-semibold">{ps.minFontSizePt ?? 7} pt</span>
            </div>
            <input
              type="range"
              min={7}
              max={13}
              step={0.5}
              value={ps.minFontSizePt ?? 7}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: { ...p.pageSettings, minFontSizePt: Number(e.target.value) },
                }))
              }
              className="w-full accent-blue-600"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between p-2 border border-slate-200 rounded-lg bg-white">
                <span>Q Gap</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={ps.questionSpacingPx ?? 6}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, questionSpacingPx: Number(e.target.value) },
                    }))
                  }
                  className="w-12 text-right font-semibold border border-slate-200 rounded px-1"
                />
              </label>
              <label className="flex items-center justify-between p-2 border border-slate-200 rounded-lg bg-white">
                <span>Ans Gap</span>
                <input
                  type="number"
                  min={0}
                  max={16}
                  value={ps.answerSpacingPx ?? 2}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, answerSpacingPx: Number(e.target.value) },
                    }))
                  }
                  className="w-12 text-right font-semibold border border-slate-200 rounded px-1"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200">
            <label className="text-[11px] font-bold text-slate-600 uppercase block">Page Margins (mm)</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['Top', 'marginTopMm'],
                  ['Bottom', 'marginBottomMm'],
                  ['Left', 'marginLeftMm'],
                  ['Right', 'marginRightMm'],
                ] as const
              ).map(([label, key]) => (
                <label key={key} className="text-xs flex items-center justify-between p-2 border border-slate-200 rounded-lg bg-white">
                  <span>{label}</span>
                  <input
                    type="number"
                    min={4}
                    max={30}
                    value={ps[key]}
                    onChange={(e) =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, [key]: Number(e.target.value) },
                      }))
                    }
                    className="w-12 text-right font-semibold border border-slate-200 rounded px-1"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 text-xs">
            <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200">
              <span className="font-medium text-slate-700">Max Short Qs / Column</span>
              <select
                value={ps.maxQuestionsPerColumn ?? 2}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    pageSettings: { ...p.pageSettings, maxQuestionsPerColumn: Number(e.target.value) as 1 | 2 },
                  }))
                }
                className="border border-slate-200 rounded px-2 py-0.5 font-semibold"
              >
                <option value={1}>1 Q / Col</option>
                <option value={2}>Max 2 / Col</option>
              </select>
            </label>
            {(
              [
                ['Compact Question Packing', 'packShortQuestions'],
                ['Black & White Print Mode', 'printMonochrome'],
                ['Show Hidden Questions', 'showHiddenQuestions'],
                ['Show Column Dividers', 'showColumnDividers'],
                ['Show Header Title', 'showHeaderTitle'],
                ['Show Page Numbers', 'showPageNumbers'],
                ['Show Alignment Grid', 'showGrid'],
                ['Snap Position to Grid', 'snapToGrid'],
              ] as const
            ).map(([label, key]) => (
              <label key={key} className="flex items-center justify-between p-2 rounded-lg bg-white border border-slate-200">
                <span className="font-medium text-slate-700">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(ps[key])}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, [key]: e.target.checked },
                    }))
                  }
                  className="accent-blue-600"
                />
              </label>
            ))}
          </div>

          <button
            onClick={() =>
              commitProject((p) => ({
                ...p,
                pageSettings: { ...DEFAULT_PAGE_SETTINGS },
                textStyle: { ...DEFAULT_TEXT_STYLE },
              }))
            }
            className="w-full py-2 text-xs font-semibold text-slate-600 border border-slate-300 rounded-xl hover:bg-slate-50"
          >
            Reset Layout
          </button>
        </div>
      );
    }

    // Export Tab
    return (
      <div className="p-3 space-y-4 overflow-y-auto h-full">
        <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2.5">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            <span className="text-xs font-bold text-slate-900">Vector A4 PDF Export</span>
          </div>
          <p className="text-[11px] text-slate-600">
            Generates genuine selectable-text PDF at exact 210 × 297 mm dimensions with embedded fonts.
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExportPdf(false)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            <button
              type="button"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExportPdf(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-white border border-blue-300 hover:bg-blue-50 text-blue-700 text-xs font-semibold disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" /> Preview / Print
            </button>
          </div>
          <button
            type="button"
            disabled={Boolean(exportBusy)}
            onClick={handleSharePdf}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-50"
          >
            <Share2 className="w-3.5 h-3.5" /> Share / Copy PDF Link
          </button>
          {lastPdfExport && (
            <div className="text-[11px] bg-white border border-slate-200 rounded-lg p-2 space-y-1">
              <div className="font-semibold text-emerald-700 flex items-center gap-1">
                <Check className="w-3.5 h-3.5" /> {lastPdfExport.fileName}
              </div>
              <div className="text-slate-600">
                {lastPdfExport.pageCount} pages · Fonts: {lastPdfExport.uniqueFonts.slice(0, 3).join(', ') || 'Embedded'}
              </div>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2.5">
          <div className="flex items-center gap-2">
            <FileImage className="w-4 h-4 text-blue-700" />
            <span className="text-xs font-bold text-slate-900">Ultra-HD PNG Pages Export</span>
          </div>
          <p className="text-[11px] text-slate-600">
            Renders every A4 PDF page directly to lossless PNG (`Page_01.png`, `Page_02.png`, ...).
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {([150, 300, 600] as const).map((d) => (
              <button
                key={d}
                onClick={() => setExportDpi(d)}
                className={`py-1.5 rounded-lg border text-xs font-bold ${
                  exportDpi === d
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 border-slate-300 text-slate-700'
                }`}
              >
                {d} DPI
              </button>
            ))}
          </div>
          <button
            disabled={Boolean(exportBusy)}
            onClick={handleExportPng}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" /> Render PNG Pages ({exportDpi} DPI)
          </button>

          {lastPngExport && (
            <div className="space-y-1.5 pt-1">
              {lastPngExport.bundleZipDownloadUrl && (
                <a
                  href={lastPngExport.bundleZipDownloadUrl}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  <Download className="w-3.5 h-3.5" /> Complete PDF + PNG ZIP ({lastPngExport.pageCount}p)
                </a>
              )}
              {lastPngExport.zipDownloadUrl && (
                <a
                  href={lastPngExport.zipDownloadUrl}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold hover:bg-blue-100"
                >
                  <Download className="w-3.5 h-3.5" /> Download All ({lastPngExport.pageCount} PNGs ZIP)
                </a>
              )}
              <div className="max-h-40 overflow-y-auto space-y-1">
                {lastPngExport.pages.map((pg) => (
                  <a
                    key={pg.pageNumber}
                    href={pg.downloadUrl}
                    download={pg.fileName}
                    className="flex items-center justify-between text-[11px] px-2 py-1 rounded bg-slate-50 hover:bg-blue-50 border border-slate-200"
                  >
                    <span className="font-semibold">{pg.fileName}</span>
                    <span className="text-slate-500">
                      {pg.widthPx}×{pg.heightPx}px
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const visiblePages = showAllPages
    ? layout.pages
    : layout.pages.filter((p) => p.pageNumber === activePageNum);

  return (
    <div className="h-dvh flex flex-col bg-slate-100 overflow-hidden">
      {/* Top Studio Bar */}
      <header className="h-14 bg-blue-700 text-white px-2 sm:px-3 lg:px-4 flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 shadow-sm">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <Link
            href="/"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-blue-600 transition-colors shrink-0"
            title="Back to Apna Micro Dashboard"
            aria-label="Back to Apna Micro Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="min-w-0 flex-1">
            <input
              aria-label="Project title"
              value={project.title}
              onChange={(e) => commitProject((p) => ({ ...p, title: e.target.value }))}
              className="bg-transparent text-sm font-bold text-white focus:bg-blue-800/60 rounded px-1.5 py-0.5 outline-none w-full max-w-[140px] sm:max-w-[260px] truncate"
            />
            <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-blue-100 px-1.5 whitespace-nowrap overflow-hidden text-ellipsis">
              <span className="hidden xs:inline">Apna Micro ·</span>
              <span>A4 · {project.pageSettings.columns} Col</span>
              <span>·</span>
              <span>{layout.totalPages}p</span>
              <span>·</span>
              <span>{entries.length} Qs</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyIdx <= 0}
            title="Undo"
            aria-label="Undo"
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg hover:bg-blue-600 disabled:opacity-40"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyIdx >= history.length - 1}
            title="Redo"
            aria-label="Redo"
            className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg hover:bg-blue-600 disabled:opacity-40"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => saveProjectToServer()}
            disabled={saving}
            aria-label="Save project"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {autoSaveActive ? 'Auto-saving...' : dirty ? 'Save*' : 'Saved'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleSharePdf}
            title="Share PDF"
            aria-label="Share PDF"
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-blue-600"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={Boolean(exportBusy)}
            onClick={() => handleExportPdf(false)}
            aria-label="Export PDF"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] rounded-lg bg-white text-blue-700 hover:bg-blue-50 text-xs font-bold shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export PDF</span>
          </button>
        </div>
      </header>

      {/* Status / Error Banner */}
      {(statusMsg || errorMsg || exportBusy) && (
        <div
          className={`px-4 py-1.5 text-xs font-medium flex items-center justify-between shrink-0 ${
            errorMsg
              ? 'bg-red-50 text-red-700 border-b border-red-200'
              : exportBusy
                ? 'bg-blue-50 text-blue-800 border-b border-blue-200'
                : 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {exportBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {errorMsg || exportBusy || statusMsg}
          </span>
          <button
            onClick={() => {
              setStatusMsg(null);
              setErrorMsg(null);
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANEL (Desktop) */}
        <aside className="hidden lg:flex w-80 xl:w-96 flex-col bg-white border-r border-slate-200 shrink-0">
          <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold">
            {(
              [
                ['qa', 'Q&A'],
                ['pages', 'Pages'],
                ['templates', 'Templates'],
                ['versions', 'Versions'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setLeftTab(id)}
                className={`py-2.5 border-b-2 transition-colors ${
                  leftTab === id
                    ? 'border-blue-600 text-blue-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">{renderLeftPanelContent()}</div>
        </aside>

        {/* CENTER LIVE A4 PREVIEW */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-200/70">
          {/* Canvas Toolbar */}
          <div className="bg-white border-b border-slate-200 px-2 sm:px-3 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
            <div className="flex items-center gap-1 sm:gap-1.5 text-xs">
              <button
                type="button"
                disabled={activePageNum <= 1}
                onClick={() => setActivePageNum((p) => Math.max(1, p - 1))}
                className="px-2 min-h-[32px] rounded border border-slate-200 bg-slate-50 disabled:opacity-40 font-semibold"
              >
                Prev
              </button>
              <span className="font-semibold text-slate-700 px-1 whitespace-nowrap">
                {activePageNum}/{layout.totalPages}
              </span>
              <button
                type="button"
                disabled={activePageNum >= layout.totalPages}
                onClick={() => setActivePageNum((p) => Math.min(layout.totalPages, p + 1))}
                className="px-2 min-h-[32px] rounded border border-slate-200 bg-slate-50 disabled:opacity-40 font-semibold"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => setShowAllPages((v) => !v)}
                className={`px-2 min-h-[32px] rounded border text-[11px] font-semibold whitespace-nowrap ${
                  showAllPages ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'
                }`}
              >
                {showAllPages ? 'Single' : 'All'}
              </button>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                title="Toggle Alignment Grid"
                aria-label="Toggle alignment grid"
                onClick={() =>
                  commitProject((p) => ({
                    ...p,
                    pageSettings: { ...p.pageSettings, showGrid: !p.pageSettings.showGrid },
                  }))
                }
                className={`inline-flex items-center justify-center w-8 h-8 rounded border ${
                  project.pageSettings.showGrid
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Snap to Grid"
                aria-label="Toggle snap to grid"
                onClick={() =>
                  commitProject((p) => ({
                    ...p,
                    pageSettings: { ...p.pageSettings, snapToGrid: !p.pageSettings.snapToGrid },
                  }))
                }
                className={`inline-flex items-center justify-center w-8 h-8 rounded border ${
                  project.pageSettings.snapToGrid
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Zoom Out"
                aria-label="Zoom out"
                onClick={() => stepZoom(-0.15)}
                className="inline-flex items-center justify-center w-8 h-8 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Zoom level"
                value={typeof zoomPreset === 'number' ? String(zoomPreset) : zoomPreset}
                onChange={(e) => {
                  const v = e.target.value;
                  setZoomPreset(v === 'fit-width' || v === 'fit-page' ? v : (Number(v) as ZoomPreset));
                }}
                className="text-xs px-1.5 sm:px-2 h-8 border border-slate-300 rounded-lg bg-white font-semibold max-w-[92px] sm:max-w-none"
              >
                <option value="fit-width">Fit Width</option>
                <option value="fit-page">Fit Page</option>
                <option value="0.5">50%</option>
                <option value="0.75">75%</option>
                <option value="1">100%</option>
                <option value="1.25">125%</option>
                <option value="1.5">150%</option>
                {typeof zoomPreset === 'number' && ![0.5, 0.75, 1, 1.25, 1.5].includes(zoomPreset) && (
                  <option value={String(zoomPreset)}>{Math.round(zoomPreset * 100)}%</option>
                )}
              </select>
              <button
                type="button"
                title="Zoom In"
                aria-label="Zoom in"
                onClick={() => stepZoom(0.15)}
                className="inline-flex items-center justify-center w-8 h-8 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Strict Capacity / Overflow Notification Bar */}
          {(layout.hiddenEntries.length > 0 || layout.overflowWarnings.length > 0) && (
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="font-semibold">
                {layout.hiddenEntries.length > 0
                  ? layout.capacitySummary
                  : `${layout.overflowWarnings.length} question(s) exceed column height — consider Space-Aware AI shortening or Multi-Page mode.`}
              </span>
              <div className="flex items-center gap-1.5">
                {layout.hiddenEntries.length > 0 && (
                  <button
                    onClick={() =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, showHiddenQuestions: true },
                      }))
                    }
                    className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
                  >
                    Display Hidden ({layout.hiddenEntries.length})
                  </button>
                )}
                <button
                  onClick={() =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, layoutMode: 'multi-page' },
                    }))
                  }
                  className="px-2.5 py-1 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold"
                >
                  Use Multi-Page Mode
                </button>
              </div>
            </div>
          )}

          {/* Scrollable A4 Viewport */}
          <div
            ref={canvasWrapRef}
            className="flex-1 overflow-auto p-2 sm:p-6 flex flex-col gap-6"
          >
            {visiblePages.map((pg) => (
              <div key={pg.pageNumber} className="mx-auto shrink-0">
                <A4PagePreview
                  project={project}
                  layout={layout}
                  page={pg}
                  zoom={computedZoom}
                  selectedEntryId={selectedEntryId}
                  onSelectEntry={(id) => {
                    setSelectedEntryId(id);
                    setEditingEntryId(id);
                  }}
                  onDragEntryOffset={(id, dx, dy) => {
                    const target = entries.find((e) => e.id === id);
                    if (!target) return;
                    updateEntry(id, {
                      styleOverrides: { ...target.styleOverrides, offsetX: dx, offsetY: dy },
                    });
                  }}
                />
              </div>
            ))}
          </div>
        </main>

        {/* RIGHT PANEL (Desktop) */}
        <aside className="hidden lg:flex w-80 flex-col bg-white border-l border-slate-200 shrink-0">
          <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-[11px] font-semibold">
            {(
              [
                ['typography', 'Text'],
                ['position', 'Position'],
                ['layout', 'Layout'],
                ['export', 'Export'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setRightTab(id)}
                className={`py-2.5 border-b-2 transition-colors ${
                  rightTab === id
                    ? 'border-blue-600 text-blue-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">{renderRightPanelContent()}</div>
        </aside>
      </div>

      {/* MOBILE BOTTOM DOCK & SHEET (< 1024px) */}
      <div className="lg:hidden bg-white border-t border-slate-200 shrink-0 pb-[env(safe-area-inset-bottom)]">
        {mobileSheet !== 'none' && (
          <div
            className={`${
              mobileSheetTall ? 'h-[78dvh]' : 'h-[54dvh]'
            } border-b border-slate-200 flex flex-col bg-white transition-[height] duration-150`}
          >
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 overflow-x-auto min-w-0">
                {mobileSheet === 'qa' ? (
                  (
                    [
                      ['qa', 'Q&A'],
                      ['pages', 'Pages'],
                      ['templates', 'Templates'],
                      ['versions', 'Versions'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setLeftTab(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                        leftTab === id ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))
                ) : mobileSheet === 'style' ? (
                  (
                    [
                      ['typography', 'Text & Font'],
                      ['position', 'Position'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setRightTab(id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                        rightTab === id ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))
                ) : (
                  <span className="text-xs font-bold uppercase text-slate-700">{mobileSheet}</span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSheetTall((v) => !v)}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[10px] font-semibold text-slate-700"
                >
                  {mobileSheetTall ? 'Compact' : 'Expand'}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSheet('none')}
                  aria-label="Close panel"
                  className="p-1.5 text-slate-600 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              {mobileSheet === 'qa' && renderLeftPanelContent()}
              {mobileSheet === 'style' && renderRightPanelContent()}
              {mobileSheet === 'layout' && renderRightPanelContent()}
              {mobileSheet === 'export' && renderRightPanelContent()}
            </div>
          </div>
        )}
        <div className="grid grid-cols-4 text-[11px] font-semibold text-slate-700">
          <button
            type="button"
            onClick={() => {
              setMobileSheet(mobileSheet === 'qa' ? 'none' : 'qa');
            }}
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 ${
              mobileSheet === 'qa' ? 'text-blue-700 bg-blue-50' : ''
            }`}
          >
            <FilePlus2 className="w-4 h-4" /> Q&amp;A / Pages
          </button>
          <button
            type="button"
            onClick={() => {
              if (rightTab !== 'typography' && rightTab !== 'position') setRightTab('typography');
              setMobileSheet(mobileSheet === 'style' ? 'none' : 'style');
            }}
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 ${
              mobileSheet === 'style' ? 'text-blue-700 bg-blue-50' : ''
            }`}
          >
            <Type className="w-4 h-4" /> Text ({project.textStyle.fontSize})
          </button>
          <button
            type="button"
            onClick={() => {
              setRightTab('layout');
              setMobileSheet(mobileSheet === 'layout' ? 'none' : 'layout');
            }}
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 ${
              mobileSheet === 'layout' ? 'text-blue-700 bg-blue-50' : ''
            }`}
          >
            <Columns className="w-4 h-4" /> {project.pageSettings.columns} Col
          </button>
          <button
            type="button"
            onClick={() => {
              setRightTab('export');
              setMobileSheet(mobileSheet === 'export' ? 'none' : 'export');
            }}
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 ${
              mobileSheet === 'export' ? 'text-blue-700 bg-blue-50' : ''
            }`}
          >
            <Download className="w-4 h-4" /> Export
          </button>
        </div>
      </div>

      {/* AI Combine Multiple Answers Modal */}
      {combineEntryId && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Combine Multiple Answers (Mode C)</h3>
                <p className="text-xs text-slate-500">
                  Paste 2 to 4 answers for this question. Common & unique details are merged without repetition.
                </p>
              </div>
              <button onClick={() => setCombineEntryId(null)} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {combineInputs.map((val, idx) => (
                <div key={idx}>
                  <label className="text-xs font-semibold text-slate-700">Answer Source {idx + 1}</label>
                  <textarea
                    rows={3}
                    value={val}
                    onChange={(e) =>
                      setCombineInputs((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Paste answer ${idx + 1}...`}
                    className="w-full mt-1 p-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setCombineEntryId(null)}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                disabled={Boolean(aiBusyId)}
                onClick={handleAiCombineSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {aiBusyId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                Synthesize One Answer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Preview Modal */}
      {pdfModalUrl && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-4xl h-[92dvh] sm:h-[88dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
              <span className="text-sm font-bold text-slate-900">Apna Micro · A4 PDF Preview</span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <a
                  href={lastPdfExport?.downloadUrl || pdfModalUrl}
                  download={lastPdfExport?.fileName || 'ApnaMicro.pdf'}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <a
                  href={pdfModalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Tab
                </a>
                <button
                  type="button"
                  onClick={() => setPdfModalUrl(null)}
                  aria-label="Close PDF preview"
                  className="p-1.5 text-slate-600 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={pdfModalUrl} className="flex-1 w-full border-0" title="PDF Preview" />
          </div>
        </div>
      )}
    </div>
  );
}
