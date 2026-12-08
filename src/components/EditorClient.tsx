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
  Eye,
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
  Minimize2,
  Minus,
  Move,
  Palette,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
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
import { BrandMark } from '@/components/BrandMark';
import {
  AiRateLimitError,
  combineAnswersClient,
  condenseMicroNotesClient,
  convertAnswerClient,
  generateClientAiAnswer,
} from '@/lib/client/aiEngine';
import { generateClientVectorPdf } from '@/lib/client/pdfGenerator';
import { importPdfInBrowser } from '@/lib/client/pdfImporter';
import {
  ClientPngExportResult,
  generateClientPngsAndZip,
} from '@/lib/client/pngGenerator';
import {
  fileToCompressedDataUrl,
  validateClientUploadedFile,
} from '@/lib/client/security';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_PAGE_SETTINGS,
  DEFAULT_TEXT_STYLE,
} from '@/lib/defaults';
import {
  createCustomTemplate,
  saveWorkspaceProject,
} from '@/lib/firebase/firestoreRepo';
import { parsedItemsToEntries } from '@/lib/import/parser';
import { paginateProject } from '@/lib/layout/paginator';
import {
  AppSettings,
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
  currentUserUid?: string | null;
  initialAppSettings?: AppSettings;
  initialSyncWarning?: string | null;
  autoAiOnOpen?: boolean;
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

function triggerClientDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function EditorClient({
  initialProject,
  initialTemplates,
  initialVersions,
  currentUserUid = null,
  initialAppSettings = DEFAULT_APP_SETTINGS,
  initialSyncWarning = null,
  autoAiOnOpen = false,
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
  const [statusMsg, setStatusMsg] = useState<string | null>(initialSyncWarning || null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // AI Combine Modal & Batch AI state
  const [combineEntryId, setCombineEntryId] = useState<string | null>(null);
  const [combineInputs, setCombineInputs] = useState<string[]>(['', '', '', '']);
  const [aiBusyId, setAiBusyId] = useState<string | null>(null);
  const [batchAiProgress, setBatchAiProgress] = useState<{ current: number; total: number } | null>(null);
  const batchCancelRef = useRef(false);
  const autoAiTriggeredRef = useRef(false);

  // Export state
  const [exportDpi, setExportDpi] = useState<150 | 300 | 600>(300);
  const [exportBusy, setExportBusy] = useState<string | null>(null);
  const [lastPdfExport, setLastPdfExport] = useState<{
    fileName: string;
    pageCount: number;
    blob: Blob;
    objectUrl: string;
    uniqueFonts: string[];
  } | null>(null);
  const [lastPngExport, setLastPngExport] = useState<ClientPngExportResult | null>(null);
  const [pdfModalUrl, setPdfModalUrl] = useState<string | null>(null);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printPreviewZoom, setPrintPreviewZoom] = useState<'fit' | 0.5 | 0.75 | 1>('fit');
  const printWrapRef = useRef<HTMLDivElement | null>(null);
  const [printContainerWidth, setPrintContainerWidth] = useState(820);

  // Custom template modal
  const [newTplName, setNewTplName] = useState('');

  // Keyboard accessibility: Escape closes active modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCombineEntryId(null);
        setPdfModalUrl(null);
        setPrintPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!printPreviewOpen) return;
    const el = printWrapRef.current;
    if (!el) return;
    setPrintContainerWidth(el.clientWidth || 820);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setPrintContainerWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [printPreviewOpen]);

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

  const saveProjectToServer = useCallback(
    async (overrideProject?: Project, isAuto = false, overrideVersions?: ProjectVersion[]): Promise<Project | null> => {
      const target = overrideProject ?? project;
      const targetVersions = overrideVersions ?? versions;
      setSaving(true);
      if (isAuto) setAutoSaveActive(true);
      setErrorMsg(null);
      try {
        const res = await saveWorkspaceProject(currentUserUid, target, targetVersions);
        setDirty(false);
        if (res.warning) {
          setErrorMsg(res.warning);
        } else if (!isAuto) {
          setStatusMsg(currentUserUid ? 'Saved to Cloud Firestore' : 'Saved locally (IndexedDB)');
          setTimeout(() => setStatusMsg(null), 2500);
        }
        return res.project;
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Save failed');
        return null;
      } finally {
        setSaving(false);
        setAutoSaveActive(false);
      }
    },
    [project, versions, currentUserUid]
  );

  // Automatic debounced saving (2.5s after edit)
  useEffect(() => {
    if (!dirty || saving || exportBusy) return;
    const timer = setTimeout(() => {
      void saveProjectToServer(project, true);
    }, 2500);
    return () => clearTimeout(timer);
  }, [dirty, saving, exportBusy, project, saveProjectToServer]);

  const saveVersionSnapshot = async () => {
    const now = new Date().toISOString();
    const nextNum = versions.length > 0 ? Math.max(...versions.map((v) => v.versionNumber)) + 1 : 1;
    const snap: ProjectVersion = {
      id: uuidv4(),
      projectId: project.id,
      versionNumber: nextNum,
      note: `Snapshot (${(project.entries ?? []).length} Qs, ${layout.totalPages} pages)`,
      snapshotJson: JSON.stringify(project),
      createdAt: now,
    };
    const nextVersions = [snap, ...versions].slice(0, 10);
    setVersions(nextVersions);
    await saveProjectToServer(project, false, nextVersions);
    setStatusMsg(`Saved version v${nextNum}`);
    setTimeout(() => setStatusMsg(null), 2500);
  };

  const restoreVersion = async (versionId: string) => {
    const found = versions.find((v) => v.id === versionId);
    if (!found) return;
    const snap = JSON.parse(found.snapshotJson) as Project;
    const restored: Project = {
      ...project,
      title: snap.title,
      subject: snap.subject,
      templateId: snap.templateId,
      pageSettings: snap.pageSettings,
      textStyle: snap.textStyle,
      entries: snap.entries ?? [],
    };
    commitProject(() => restored);
    await saveProjectToServer(restored, false, versions);
    setDirty(false);
    setStatusMsg(`Restored v${found.versionNumber}`);
    setTimeout(() => setStatusMsg(null), 2500);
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

  // AI Mode A / E: Space-Aware Question -> Micro-Answer (or Regenerate)
  const handleAiGenerate = async (entry: QAEntry) => {
    const isRegenerate = Boolean(entry.answerFormatted.trim());
    setAiBusyId(entry.id);
    setErrorMsg(null);
    try {
      const data = await generateClientAiAnswer({
        questionText: entry.questionText,
        marks: entry.marks,
        subject: project.subject,
        existingAnswer: isRegenerate ? entry.answerFormatted : undefined,
        regenerate: isRegenerate,
        settings: initialAppSettings,
        project,
        entry,
      });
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
      setStatusMsg(
        `${isRegenerate ? 'Regenerated' : 'Generated'} ${entry.marks}-mark answer via ${data.provider}`
      );
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'AI generation failed');
    } finally {
      setAiBusyId(null);
    }
  };

  // Batch AI Generation for Unanswered Questions (PDF-to-Answers workflow)
  const handleGenerateAllAnswers = async (explicitTargets?: QAEntry[]) => {
    const sourceList = explicitTargets ?? entries;
    const queue = sourceList.filter((e) => e.questionText.trim().length > 0 && !e.answerFormatted.trim());
    if (queue.length === 0) {
      setStatusMsg('All questions already have answers. Use Regenerate on individual cards.');
      setTimeout(() => setStatusMsg(null), 3000);
      return;
    }

    batchCancelRef.current = false;
    setErrorMsg(null);
    let completed = 0;

    for (let i = 0; i < queue.length; i++) {
      if (batchCancelRef.current) break;
      const item = queue[i];
      setBatchAiProgress({ current: i + 1, total: queue.length });
      setAiBusyId(item.id);
      let attempt = 0;
      let itemDone = false;

      while (!itemDone && attempt < 4 && !batchCancelRef.current) {
        try {
          const data = await generateClientAiAnswer({
            questionText: item.questionText,
            marks: item.marks,
            subject: project.subject,
            settings: initialAppSettings,
            project,
            entry: item,
          });
          updateEntry(item.id, {
            answerFormatted: data.answerFormatted,
            answerRaw: item.answerRaw || data.answerFormatted,
            sourceType: 'ai_generated',
            aiStatus: 'generated',
            needsReview: false,
            reviewNote: data.reviewNote,
          });
          completed++;
          itemDone = true;
          setStatusMsg(null);
          if (i < queue.length - 1 && !batchCancelRef.current) {
            await new Promise((r) => setTimeout(r, 250));
          }
        } catch (e) {
          if (e instanceof AiRateLimitError && attempt < 3) {
            attempt++;
            const waitSec = Math.max(2, Math.min(35, e.retryAfterSec || 6));
            for (let rem = waitSec; rem > 0; rem--) {
              if (batchCancelRef.current) break;
              setStatusMsg(`Rate limit reached (${item.questionNumber}) — resuming in ${rem}s...`);
              await new Promise((r) => setTimeout(r, 1000));
            }
            continue;
          }
          const msg = e instanceof Error ? e.message : 'AI generation stopped.';
          setErrorMsg(`Stopped at ${item.questionNumber}: ${msg}`);
          break;
        }
      }

      setAiBusyId(null);
      if (!itemDone) break;
    }

    setBatchAiProgress(null);
    if (completed > 0) {
      setStatusMsg(`Generated ${completed} of ${queue.length} answer(s) using Platform AI`);
      setTimeout(() => setStatusMsg(null), 4000);
    }
  };

  useEffect(() => {
    if (autoAiTriggeredRef.current || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const shouldRun = autoAiOnOpen || params.get('autoAi') === '1';
    if (!shouldRun) return;
    const doneKey = `am_autoai_done_${initialProject.id}`;
    if (window.sessionStorage.getItem(doneKey) === '1') return;
    autoAiTriggeredRef.current = true;
    window.sessionStorage.setItem(doneKey, '1');
    void handleGenerateAllAnswers(initialProject.entries ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // AI Mode D: Compact Micro Notes compression
  const handleAiCondense = async (entry: QAEntry) => {
    const source = entry.answerFormatted || entry.answerRaw;
    if (!source.trim()) {
      setErrorMsg('Add or generate an answer first before compacting into Micro Notes.');
      return;
    }
    setAiBusyId(entry.id);
    setErrorMsg(null);
    try {
      const data = await condenseMicroNotesClient({
        questionText: entry.questionText,
        existingAnswer: source,
        marks: entry.marks,
        subject: project.subject,
        settings: initialAppSettings,
        project,
        entry,
      });
      updateEntry(entry.id, {
        answerFormatted: data.answerFormatted,
        aiStatus: 'converted',
        reviewNote: data.reviewNote,
      });
      setStatusMsg(`Created compact Micro Notes via ${data.provider}`);
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Compact Micro failed');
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
      const data = await convertAnswerClient({
        questionText: entry.questionText,
        existingAnswer: source,
        marks: entry.marks,
        settings: initialAppSettings,
      });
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
      const data = await combineAnswersClient({
        questionText: entry.questionText,
        answers: nonEmpty,
        marks: entry.marks,
        settings: initialAppSettings,
      });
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
    const check = await validateClientUploadedFile(file, ['.png', '.jpg', '.jpeg', '.webp', '.svg']);
    if (!check.ok) {
      setErrorMsg(check.error);
      return;
    }
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 900);
      const entry = entries.find((e) => e.id === entryId);
      if (!entry) return;
      const newDiag: DiagramAttachment = {
        id: uuidv4(),
        type: file.name.toLowerCase().endsWith('.svg') ? 'svg' : 'image',
        ...(file.name.toLowerCase().endsWith('.svg')
          ? { svgMarkup: await file.text() }
          : { url: dataUrl }),
        caption: file.name.replace(/\.[^.]+$/, ''),
        widthPercent: 88,
        align: 'center',
        offsetX: 0,
        offsetY: 0,
      };
      updateEntry(entryId, { diagrams: [...(entry.diagrams ?? []), newDiag] });
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Diagram processing failed');
    }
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

  /** Strips or restores vertical line/paragraph spacing across the active sheet. */
  const toggleRemoveLineSpace = (enable?: boolean) => {
    commitProject((p) => {
      const next = enable ?? !p.pageSettings.removeLineSpace;
      return {
        ...p,
        pageSettings: {
          ...p.pageSettings,
          removeLineSpace: next,
          answerSpacingPx: next ? 0 : DEFAULT_PAGE_SETTINGS.answerSpacingPx,
        },
        textStyle: {
          ...p.textStyle,
          lineHeight: next ? Math.min(p.textStyle.lineHeight, 0.96) : DEFAULT_TEXT_STYLE.lineHeight,
          paragraphSpacing: next ? 0 : DEFAULT_TEXT_STYLE.paragraphSpacing,
          paddingPx: next ? 0 : DEFAULT_TEXT_STYLE.paddingPx,
          marginPx: next ? 0 : DEFAULT_TEXT_STYLE.marginPx,
        },
      };
    });
  };

  const saveCurrentAsTemplate = async () => {
    if (!newTplName.trim()) return;
    const tpl = await createCustomTemplate({
      name: newTplName.trim(),
      description: `${project.pageSettings.columns} columns · ${project.textStyle.fontSize}pt`,
      pageSettings: project.pageSettings,
      textStyle: project.textStyle,
    });
    setTemplates((prev) => [tpl, ...prev]);
    setNewTplName('');
    setStatusMsg('Saved custom template');
    setTimeout(() => setStatusMsg(null), 2500);
  };

  const handleExportPdf = async (openPreviewModal = false) => {
    setExportBusy('Generating selectable-text A4 PDF inside browser...');
    setErrorMsg(null);
    try {
      const res = await generateClientVectorPdf(project);
      if (lastPdfExport?.objectUrl) URL.revokeObjectURL(lastPdfExport.objectUrl);
      const objectUrl = URL.createObjectURL(res.blob);
      setLastPdfExport({
        fileName: res.fileName,
        pageCount: res.pageCount,
        blob: res.blob,
        objectUrl,
        uniqueFonts: res.embeddedFonts,
      });
      if (openPreviewModal) {
        setPdfModalUrl(objectUrl);
      } else {
        triggerClientDownload(res.blob, res.fileName);
      }
      setStatusMsg(`Vector A4 PDF ready (${res.pageCount} page${res.pageCount === 1 ? '' : 's'})`);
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
      if (lastPngExport) {
        lastPngExport.pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      }
      const res = await generateClientPngsAndZip(project, exportDpi, (m) => setExportBusy(m));
      setLastPngExport(res);
      setStatusMsg(`Rendered ${res.pageCount} PNG page(s) at ${exportDpi} DPI`);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PNG export failed');
    } finally {
      setExportBusy(null);
    }
  };

  const handleSharePdf = async () => {
    try {
      const pdf = lastPdfExport ?? (await (async () => {
        setExportBusy('Preparing PDF to share...');
        const r = await generateClientVectorPdf(project);
        const objUrl = URL.createObjectURL(r.blob);
        const next = { fileName: r.fileName, pageCount: r.pageCount, blob: r.blob, objectUrl: objUrl, uniqueFonts: r.embeddedFonts };
        setLastPdfExport(next);
        return next;
      })());
      const file = new File([pdf.blob], pdf.fileName, { type: 'application/pdf' });
      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: project.title, files: [file] });
        return;
      }
      triggerClientDownload(pdf.blob, pdf.fileName);
      setStatusMsg('PDF downloaded (browser share sheet unavailable on this device)');
      setTimeout(() => setStatusMsg(null), 2500);
    } catch {
      // User cancelled share or fallback
    } finally {
      setExportBusy(null);
    }
  };

  const handleImportInsideEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExportBusy('Extracting PDF content inside browser...');
    setErrorMsg(null);
    try {
      const outcome = await importPdfInBrowser(file, {
        ocrLang: 'eng+hin',
        enableOcrForScanned: true,
        onProgress: (m) => setExportBusy(m),
      });
      const added = parsedItemsToEntries(project.id, outcome.items, entries.length);
      commitProject((prev) => ({
        ...prev,
        entries: [...(prev.entries ?? []), ...added],
      }));
      setExportBusy(null);
      if (added.some((item) => !item.answerFormatted.trim())) {
        setStatusMsg(`Extracted ${added.length} Qs from ${file.name}. Generating answers...`);
        void handleGenerateAllAnswers(added);
      } else {
        setStatusMsg(`Imported ${added.length} item(s) from ${file.name}`);
      }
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
          <div className="p-3 border-b border-[#E5E5E5] space-y-2 bg-[#FAFAFA]">
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={addEntry}
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold rounded-xl shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Question
              </button>
              <label className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 bg-white border border-[#D4D4D4] hover:border-[#111111] text-[#111111] text-xs font-bold rounded-xl cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#E31E24]" /> Upload PDF
                <input type="file" accept=".pdf" className="hidden" onChange={handleImportInsideEditor} />
              </label>
            </div>
            {(batchAiProgress || entries.some((e) => e.questionText.trim() && !e.answerFormatted.trim())) && (
              <div className="flex items-center gap-2">
                {batchAiProgress ? (
                  <button
                    type="button"
                    onClick={() => {
                      batchCancelRef.current = true;
                    }}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#111111] text-white text-xs font-bold cursor-pointer"
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E31E24]" />
                    Stop AI ({batchAiProgress.current}/{batchAiProgress.total})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleGenerateAllAnswers()}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] text-[#E31E24] text-xs font-bold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Generate All Answers
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {entries.length === 0 && (
              <div className="text-center py-8 px-4 border border-dashed border-[#D4D4D4] rounded-2xl bg-white space-y-2">
                <div className="flex justify-center">
                  <BrandMark variant="symbol" compact />
                </div>
                <p className="text-sm font-bold text-[#111111]">No questions yet</p>
                <p className="text-xs text-[#525252]">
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
                      ? 'border-[#E31E24] ring-2 ring-[#FEF2F2]'
                      : entry.needsReview
                        ? 'border-[#111111] bg-[#FAFAFA] hover:border-[#E31E24]'
                        : 'border-[#E5E5E5] hover:border-[#111111]'
                  }`}
                >
                  <div className="p-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <GripVertical className="w-3.5 h-3.5 text-[#A3A3A3] cursor-grab shrink-0" />
                        <span className="px-1.5 py-0.5 rounded bg-[#E31E24] text-white text-[10px] font-bold">
                          {entry.questionNumber || `Q${idx + 1}`}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F5F5F5] border border-[#E5E5E5] text-[#111111] text-[10px] font-bold">
                          {entry.marks} Marks
                        </span>
                        {entry.ocrConfidence !== null && entry.ocrConfidence !== undefined && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              entry.ocrConfidence < 82
                                ? 'bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24]'
                                : 'bg-[#F5F5F5] text-[#111111]'
                            }`}
                          >
                            OCR {entry.ocrConfidence}%
                          </span>
                        )}
                        {entry.aiStatus === 'generated' && (
                          <span className="px-1.5 py-0.5 rounded bg-[#111111] text-white text-[10px] font-bold">
                            AI Generated
                          </span>
                        )}
                        {entry.needsReview && (
                          <span className="px-1.5 py-0.5 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] text-[10px] font-bold">
                            Needs Review
                          </span>
                        )}
                        {isHiddenOverflow && (
                          <span className="px-1.5 py-0.5 rounded bg-[#E5E5E5] text-[#111111] text-[10px] font-bold">
                            Hidden (Capacity)
                          </span>
                        )}
                        {isColOverflow && (
                          <span className="px-1.5 py-0.5 rounded bg-[#E31E24] text-white text-[10px] font-bold">
                            Exceeds Column
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-[#111111] mt-1 line-clamp-2">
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
                        className="p-1 text-[#737373] hover:text-[#111111] rounded cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Move Down"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          moveEntry(entry.id, 1);
                        }}
                        className="p-1 text-[#737373] hover:text-[#111111] rounded cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Duplicate"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          duplicateEntry(entry.id);
                        }}
                        className="p-1 text-[#737373] hover:text-[#111111] rounded cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        title="Delete"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          deleteEntry(entry.id);
                        }}
                        className="p-1 text-[#737373] hover:text-[#E31E24] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Quick action bar */}
                  <div className="px-2.5 pb-2.5 flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setEditingEntryId(isEditing ? null : entry.id);
                      }}
                      className="min-h-[34px] text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#111111] hover:bg-[#262626] text-white cursor-pointer"
                    >
                      {isEditing ? 'Done' : 'Edit Q&A'}
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleAiGenerate(entry);
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] text-[#E31E24] disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : entry.answerFormatted.trim() ? (
                        <RefreshCw className="w-3 h-3" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      {entry.answerFormatted.trim() ? 'Regenerate' : 'AI Answer'}
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleAiCondense(entry);
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white border border-[#D4D4D4] hover:border-[#111111] text-[#111111] disabled:opacity-50 cursor-pointer"
                    >
                      <Minimize2 className="w-3 h-3 text-[#E31E24]" /> Compact Micro
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        handleAiConvert(entry);
                      }}
                      className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#F5F5F5] border border-[#D4D4D4] hover:border-[#111111] text-[#111111] disabled:opacity-50 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3 text-[#E31E24]" /> Format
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
                      className="min-h-[34px] inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white border border-[#D4D4D4] hover:border-[#111111] text-[#111111] cursor-pointer"
                    >
                      <Layers className="w-3 h-3 text-[#111111]" /> Combine
                    </button>
                  </div>

                  {isEditing && (
                    <div
                      onClick={(ev) => ev.stopPropagation()}
                      className="border-t border-[#E5E5E5] p-2.5 space-y-2.5 bg-[#FAFAFA] rounded-b-xl"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">Q. No.</label>
                          <input
                            value={entry.questionNumber}
                            onChange={(e) => updateEntry(entry.id, { questionNumber: e.target.value })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">Marks</label>
                          <select
                            value={entry.marks}
                            onChange={(e) => updateEntry(entry.id, { marks: Number(e.target.value) })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                          >
                            {[2, 4, 6, 8, 10, 12, 16, 25].map((m) => (
                              <option key={m} value={m}>
                                {m} Marks
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">Module</label>
                          <input
                            value={entry.moduleName}
                            placeholder="Optional"
                            onChange={(e) => updateEntry(entry.id, { moduleName: e.target.value })}
                            className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">Heading / Topic Title</label>
                        <input
                          value={entry.title}
                          onChange={(e) => updateEntry(entry.id, { title: e.target.value })}
                          className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] font-bold focus:border-[#E31E24] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">Question Text</label>
                        <textarea
                          rows={2}
                          value={entry.questionText}
                          onChange={(e) => updateEntry(entry.id, { questionText: e.target.value })}
                          className="w-full px-2.5 py-1.5 sm:py-1 text-sm sm:text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] sm:text-[10px] font-bold text-[#525252]">
                            Formatted Micro Notes Answer
                          </label>
                          {entry.needsReview && (
                            <button
                              type="button"
                              onClick={() => updateEntry(entry.id, { needsReview: false, aiStatus: 'approved' })}
                              className="inline-flex items-center gap-1 text-[11px] sm:text-[10px] font-bold text-[#E31E24] hover:underline cursor-pointer"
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
                          className="w-full px-2.5 py-1.5 text-sm sm:text-xs font-mono border border-[#D4D4D4] rounded-lg bg-white text-[#111111] leading-relaxed focus:border-[#E31E24] focus:outline-none"
                        />
                        {entry.reviewNote && (
                          <p className="text-[10px] text-[#E31E24] bg-[#FEF2F2] border border-[#FECACA] rounded px-2 py-1 mt-1 font-medium">
                            {entry.reviewNote}
                          </p>
                        )}
                      </div>

                      {/* Diagrams section */}
                      <div className="pt-1 border-t border-[#E5E5E5]">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[10px] font-bold text-[#525252] uppercase">
                            Diagrams &amp; Images ({entry.diagrams?.length ?? 0})
                          </span>
                          <div className="flex gap-1.5">
                            <label className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded bg-white border border-[#D4D4D4] cursor-pointer hover:border-[#111111]">
                              <ImageIcon className="w-3 h-3 text-[#E31E24]" /> Upload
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
                              className="text-[10px] font-bold px-2 py-1 rounded bg-white border border-[#D4D4D4] hover:border-[#111111] cursor-pointer"
                            >
                              + Block SVG
                            </button>
                          </div>
                        </div>

                        {(entry.diagrams ?? []).map((d) => (
                          <div key={d.id} className="p-2 bg-white border border-[#E5E5E5] rounded mb-1.5 space-y-1.5">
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
                                className="flex-1 text-[11px] px-1.5 py-0.5 border border-[#D4D4D4] rounded"
                              />
                              <button
                                onClick={() =>
                                  updateEntry(entry.id, {
                                    diagrams: entry.diagrams.filter((x) => x.id !== d.id),
                                  })
                                }
                                className="text-[#E31E24] hover:text-[#B01419] cursor-pointer"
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
                                className="flex-1 accent-[#E31E24]"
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
                                className="border border-[#D4D4D4] rounded px-1 py-0.5"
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
          <div className="text-xs font-bold text-[#525252] mb-2">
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
                className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                  activePageNum === p.pageNumber && !showAllPages
                    ? 'border-[#E31E24] bg-[#FEF2F2]'
                    : 'border-[#E5E5E5] bg-white hover:border-[#111111]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#111111]">Page {p.pageNumber}</span>
                  <span className="text-[10px] font-bold text-[#E31E24]">
                    {p.columns.length} cols
                  </span>
                </div>
                <div className="text-[11px] text-[#525252] mt-1 truncate">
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
          <div className="bg-[#FAFAFA] border border-[#E5E5E5] rounded-xl p-2.5 space-y-2">
            <div className="text-[11px] font-bold text-[#111111]">Save Current Layout as Template</div>
            <div className="flex gap-1.5">
              <input
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="Template name..."
                className="flex-1 text-xs px-2 py-1.5 rounded-lg border border-[#D4D4D4] bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
              />
              <button
                onClick={saveCurrentAsTemplate}
                className="px-2.5 py-1.5 rounded-lg bg-[#E31E24] text-white text-xs font-bold hover:bg-[#C8191E] cursor-pointer"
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
                  className={`w-full text-left p-3 rounded-xl border transition-all bg-white cursor-pointer ${
                    active ? 'border-[#E31E24] ring-2 ring-[#FEF2F2]' : 'border-[#E5E5E5] hover:border-[#111111]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111111]">{tpl.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#111111] text-white font-bold shrink-0">
                      {tpl.previewBadge}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#525252] mt-1">{tpl.description}</p>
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
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#E31E24] text-white text-xs font-bold hover:bg-[#C8191E] cursor-pointer"
        >
          <History className="w-3.5 h-3.5" /> Save Version Snapshot
        </button>
        {versions.length === 0 ? (
          <p className="text-xs text-[#525252] text-center py-6">No saved snapshots yet.</p>
        ) : (
          versions.map((v) => (
            <div key={v.id} className="p-2.5 rounded-xl border border-[#E5E5E5] bg-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#111111]">v{v.versionNumber}</span>
                <button
                  onClick={() => restoreVersion(v.id)}
                  className="text-[11px] font-bold text-[#E31E24] hover:underline cursor-pointer"
                >
                  Restore
                </button>
              </div>
              <p className="text-[11px] text-[#525252]">{v.note}</p>
              <p className="text-[10px] text-[#737373]">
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
        const clamped = Math.min(24, Math.max(3, nextSize));
        commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, fontSize: clamped } }));
      };

      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          {/* Font Size */}
          <div className="p-3 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111111]">
                Text Size: <span className="text-[#E31E24]">{currentSize} pt</span>
              </span>
              <button
                onClick={() => setFontSize(DEFAULT_TEXT_STYLE.fontSize)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E31E24] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset ({DEFAULT_TEXT_STYLE.fontSize})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                aria-label="Decrease font size"
                onClick={() => setFontSize(Math.max(3, ts.fontSize - 0.5))}
                className="p-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#111111] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={3}
                max={24}
                step={0.5}
                value={ts.fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="flex-1 accent-[#E31E24]"
              />
              <button
                aria-label="Increase font size"
                onClick={() => setFontSize(ts.fontSize + 0.5)}
                className="p-1.5 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#111111] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <input
                type="number"
                min={3}
                max={24}
                step={0.5}
                value={ts.fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-14 px-1.5 py-1 text-xs text-center border border-[#D4D4D4] rounded-lg bg-white font-bold"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {[3, 3.5, 4, 4.5, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18].map((sz) => (
                <button
                  key={sz}
                  onClick={() => setFontSize(sz)}
                  className={`px-2 py-0.5 text-[11px] rounded font-bold cursor-pointer ${
                    ts.fontSize === sz
                      ? 'bg-[#E31E24] text-white'
                      : 'bg-white border border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Font Family & Decoration */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[#525252] uppercase">Font Family</label>
            <select
              value={ts.fontFamily}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  textStyle: { ...p.textStyle, fontFamily: e.target.value as FontFamilyId },
                }))
              }
              className="w-full px-2.5 py-2 text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111]"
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
                className={`p-2 rounded-lg border flex justify-center cursor-pointer ${
                  ts.bold ? 'bg-[#E31E24] text-white border-[#E31E24]' : 'bg-white border-[#D4D4D4] text-[#111111]'
                }`}
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                title="Italic"
                onClick={() => commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, italic: !ts.italic } }))}
                className={`p-2 rounded-lg border flex justify-center cursor-pointer ${
                  ts.italic ? 'bg-[#E31E24] text-white border-[#E31E24]' : 'bg-white border-[#D4D4D4] text-[#111111]'
                }`}
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                title="Underline"
                onClick={() =>
                  commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, underline: !ts.underline } }))
                }
                className={`p-2 rounded-lg border flex justify-center cursor-pointer ${
                  ts.underline ? 'bg-[#E31E24] text-white border-[#E31E24]' : 'bg-white border-[#D4D4D4] text-[#111111]'
                }`}
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
              {(['left', 'justify', 'center'] as const).map((al) => (
                <button
                  key={al}
                  onClick={() => commitProject((p) => ({ ...p, textStyle: { ...p.textStyle, textAlign: al } }))}
                  className={`py-1.5 text-[10px] font-bold uppercase rounded-lg border cursor-pointer ${
                    ts.textAlign === al
                      ? 'bg-[#E31E24] text-white border-[#E31E24]'
                      : 'bg-white border-[#D4D4D4] text-[#111111]'
                  }`}
                >
                  {al.slice(0, 4)}
                </button>
              ))}
            </div>
          </div>

          {/* Spacing Controls */}
          <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5]">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-[#525252] uppercase">Spacing &amp; Heading</label>
              <button
                type="button"
                onClick={() => toggleRemoveLineSpace()}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition-colors cursor-pointer ${
                  ps.removeLineSpace
                    ? 'bg-[#E31E24] text-white border-[#E31E24]'
                    : 'bg-white text-[#111111] border-[#111111] hover:bg-[#FEF2F2]'
                }`}
              >
                {ps.removeLineSpace ? 'Line Space Removed' : 'Remove Line Space'}
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Heading Size</span>
                <span className="font-bold">{ts.headingSize} pt</span>
              </div>
              <input
                type="range"
                min={4}
                max={28}
                step={0.5}
                value={ts.headingSize}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, headingSize: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#E31E24]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Line Spacing</span>
                <span className="font-bold">{ts.lineHeight.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.85}
                max={2.0}
                step={0.01}
                value={ts.lineHeight}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, lineHeight: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#E31E24]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Letter Spacing</span>
                <span className="font-bold">{ts.letterSpacing} px</span>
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
                className="w-full accent-[#E31E24]"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span>Paragraph Spacing</span>
                <span className="font-bold">{ts.paragraphSpacing} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={14}
                step={0.5}
                value={ts.paragraphSpacing}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    textStyle: { ...p.textStyle, paragraphSpacing: Number(e.target.value) },
                  }))
                }
                className="w-full accent-[#E31E24]"
              />
            </div>
          </div>

          {/* Color Controls */}
          <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-[#525252] uppercase flex items-center gap-1">
                <Palette className="w-3.5 h-3.5 text-[#E31E24]" /> Colors
              </label>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#111111]">
                <input
                  type="checkbox"
                  checked={ps.printMonochrome}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, printMonochrome: e.target.checked },
                    }))
                  }
                  className="accent-[#E31E24]"
                />
                Print B&amp;W
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs flex items-center justify-between p-2 border border-[#E5E5E5] rounded-lg bg-white">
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
              <label className="text-xs flex items-center justify-between p-2 border border-[#E5E5E5] rounded-lg bg-white">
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
          <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs">
            <div className="font-bold text-[#111111]">
              {selectedEntry
                ? `Selected Block: ${selectedEntry.questionNumber}`
                : 'Global Block Position & Padding'}
            </div>
            <p className="text-[11px] text-[#525252] mt-0.5">
              Click any question on the A4 page to customize its individual size, padding, color, or position.
            </p>
            {selectedEntry && (
              <button
                onClick={() => updateEntry(selectedEntry.id, { styleOverrides: {} })}
                className="mt-1.5 text-[11px] font-bold text-[#E31E24] hover:underline cursor-pointer"
              >
                Reset Block Overrides
              </button>
            )}
          </div>

          {selectedEntry && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-bold">Block Font Size</span>
                <span>{ov.fontSize ?? ts.fontSize} pt</span>
              </div>
              <input
                type="range"
                min={3}
                max={24}
                step={0.5}
                value={ov.fontSize ?? ts.fontSize}
                onChange={(e) => updateTarget({ fontSize: Number(e.target.value) })}
                className="w-full accent-[#E31E24]"
              />
            </div>
          )}

          {/* Padding & Margin */}
          <div className="space-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-bold">Padding</span>
                <span>{pad} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                value={pad}
                onChange={(e) => updateTarget({ paddingPx: Number(e.target.value) })}
                className="w-full accent-[#E31E24]"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-bold">Block Margin</span>
                <span>{mar} px</span>
              </div>
              <input
                type="range"
                min={0}
                max={16}
                value={mar}
                onChange={(e) => updateTarget({ marginPx: Number(e.target.value) })}
                className="w-full accent-[#E31E24]"
              />
            </div>
          </div>

          {/* Relative Position / Nudge */}
          <div className="p-3 rounded-xl border border-[#E5E5E5] bg-white space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111111] flex items-center gap-1">
                <Move className="w-3.5 h-3.5 text-[#E31E24]" /> Position &amp; Relative Offset
              </span>
              <button
                onClick={() => updateTarget({ offsetX: 0, offsetY: 0 })}
                className="text-[11px] font-bold text-[#E31E24] hover:underline cursor-pointer"
              >
                Center (0, 0)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 max-w-[160px] mx-auto">
              <div />
              <button
                onClick={() => updateTarget({ offsetY: oy - step })}
                className="p-2 rounded-lg border border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2] flex justify-center cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <div />
              <button
                onClick={() => updateTarget({ offsetX: ox - step })}
                className="p-2 rounded-lg border border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2] text-xs font-bold cursor-pointer"
              >
                ←
              </button>
              <div className="p-2 text-center text-[10px] font-mono bg-[#F5F5F5] rounded-lg">
                {ox},{oy}
              </div>
              <button
                onClick={() => updateTarget({ offsetX: ox + step })}
                className="p-2 rounded-lg border border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2] text-xs font-bold cursor-pointer"
              >
                →
              </button>
              <div />
              <button
                onClick={() => updateTarget({ offsetY: oy + step })}
                className="p-2 rounded-lg border border-[#D4D4D4] hover:border-[#E31E24] hover:bg-[#FEF2F2] flex justify-center cursor-pointer"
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
          {/* Quick Preset */}
          <div className="p-2.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-[#111111] uppercase tracking-wide">
                Handmade Print Presets
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#111111] text-white">
                4-Col
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                commitProject((p) => ({
                  ...p,
                  templateId: 'classic-handmade-micro',
                  pageSettings: { ...DEFAULT_PAGE_SETTINGS },
                  textStyle: { ...DEFAULT_TEXT_STYLE },
                }))
              }
              className="w-full py-2 px-3 rounded-lg bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-extrabold tracking-wide transition-colors cursor-pointer"
            >
              CLASSIC HANDMADE MICRO (7pt)
            </button>
            <button
              type="button"
              onClick={() => {
                const tpl = templates.find((t) => t.id === 'ultra-micro-dense');
                if (tpl) applyTemplate(tpl);
              }}
              className="w-full py-2 px-3 rounded-lg bg-[#111111] hover:bg-[#262626] text-white text-xs font-extrabold tracking-wide transition-colors cursor-pointer"
            >
              ULTRA MICRO · NO LINE SPACE (5.5pt)
            </button>
          </div>

          {/* Distribution Mode */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#525252] uppercase block">
              Page Distribution Mode
            </label>
            <select
              aria-label="Page distribution mode"
              value={ps.layoutMode || 'multi-page'}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: {
                    ...p.pageSettings,
                    layoutMode: e.target.value as
                      | 'strict-single-page'
                      | 'multi-page'
                      | 'flow'
                      | 'one-per-col-clip'
                      | 'full-fill',
                  },
                }))
              }
              className="w-full px-2.5 py-2 text-xs font-bold border border-[#D4D4D4] rounded-lg bg-white text-[#111111]"
            >
              <option value="multi-page">Multi-Page Atomic (4-Col Default)</option>
              <option value="one-per-col-clip">1 Question / Column (Strict · Clip Excess)</option>
              <option value="full-fill">Full Fill (Zero Bottom White Space)</option>
              <option value="flow">Continuous Flow (Split Long Q&amp;As)</option>
              <option value="strict-single-page">Strict Single-Page A4 Overflow</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-[#525252] uppercase block">
              Print / PDF Sheet Format
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['portrait-a4', 'Portrait A4'],
                  ['two-up-landscape', '2-Up Landscape'],
                ] as const
              ).map(([mode, label]) => {
                const active = (ps.printSheetMode ?? 'portrait-a4') === mode;
                return (
                  <button
                    type="button"
                    key={mode}
                    onClick={() =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, printSheetMode: mode },
                      }))
                    }
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer ${
                      active
                        ? 'bg-[#E31E24] text-white border-[#E31E24] shadow-xs'
                        : 'bg-white border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-[#525252] uppercase block mb-2">
              A4 Columns ({ps.columns})
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {([1, 2, 3, 4, 5, 6] as const).map((cols) => (
                <button
                  key={cols}
                  onClick={() =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, columns: cols },
                    }))
                  }
                  className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                    ps.columns === cols
                      ? 'bg-[#E31E24] text-white border-[#E31E24] shadow-xs'
                      : 'bg-white border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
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
              <span className="font-bold">{ps.columnGapMm} mm</span>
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
              className="w-full accent-[#E31E24]"
            />

            <div className="flex justify-between text-xs">
              <span>Divider Line Thickness</span>
              <span className="font-bold">{(ps.dividerThicknessPx ?? 0.4).toFixed(1)} px</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.0}
              step={0.1}
              value={ps.dividerThicknessPx ?? 0.4}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: { ...p.pageSettings, dividerThicknessPx: Number(e.target.value) },
                }))
              }
              className="w-full accent-[#E31E24]"
            />

            <div className="flex justify-between text-xs">
              <span>Min Readable Font Size</span>
              <span className="font-bold">{ps.minFontSizePt ?? 3} pt</span>
            </div>
            <input
              type="range"
              min={3}
              max={13}
              step={0.5}
              value={ps.minFontSizePt ?? 3}
              onChange={(e) =>
                commitProject((p) => ({
                  ...p,
                  pageSettings: { ...p.pageSettings, minFontSizePt: Number(e.target.value) },
                }))
              }
              className="w-full accent-[#E31E24]"
            />

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between p-2 border border-[#E5E5E5] rounded-lg bg-white">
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
                  className="w-12 text-right font-bold border border-[#D4D4D4] rounded px-1"
                />
              </label>
              <label className="flex items-center justify-between p-2 border border-[#E5E5E5] rounded-lg bg-white">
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
                  className="w-12 text-right font-bold border border-[#D4D4D4] rounded px-1"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E5E5E5]">
            <label className="text-[11px] font-bold text-[#525252] uppercase block">Page Margins (mm)</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['Top', 'marginTopMm'],
                  ['Bottom', 'marginBottomMm'],
                  ['Left', 'marginLeftMm'],
                  ['Right', 'marginRightMm'],
                ] as const
              ).map(([label, key]) => (
                <label key={key} className="text-xs flex items-center justify-between p-2 border border-[#E5E5E5] rounded-lg bg-white">
                  <span>{label}</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={ps[key]}
                    onChange={(e) =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, [key]: Number(e.target.value) },
                      }))
                    }
                    className="w-12 text-right font-bold border border-[#D4D4D4] rounded px-1"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E5E5E5] text-xs">
            <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#E5E5E5]">
              <span className="font-semibold text-[#111111]">Max Qs / Column</span>
              <select
                value={ps.maxQuestionsPerColumn ?? 0}
                onChange={(e) =>
                  commitProject((p) => ({
                    ...p,
                    pageSettings: { ...p.pageSettings, maxQuestionsPerColumn: Number(e.target.value) as 0 | 1 | 2 | 3 | 4 },
                  }))
                }
                className="border border-[#D4D4D4] rounded px-2 py-0.5 font-bold"
              >
                <option value={0}>Auto (Fill Column)</option>
                <option value={1}>1 Q / Col</option>
                <option value={2}>Max 2 / Col</option>
                <option value={3}>Max 3 / Col</option>
                <option value={4}>Max 4 / Col</option>
              </select>
            </label>
            <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#FECACA]">
              <span className="font-bold text-[#111111]">Remove Line Space</span>
              <input
                type="checkbox"
                checked={Boolean(ps.removeLineSpace)}
                onChange={(e) => toggleRemoveLineSpace(e.target.checked)}
                className="accent-[#E31E24]"
              />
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
              <label key={key} className="flex items-center justify-between p-2 rounded-lg bg-white border border-[#E5E5E5]">
                <span className="font-medium text-[#111111]">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(ps[key])}
                  onChange={(e) =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, [key]: e.target.checked },
                    }))
                  }
                  className="accent-[#E31E24]"
                />
              </label>
            ))}
          </div>

          <button
            onClick={() =>
              commitProject((p) => ({
                ...p,
                templateId: 'classic-handmade-micro',
                pageSettings: { ...DEFAULT_PAGE_SETTINGS },
                textStyle: { ...DEFAULT_TEXT_STYLE },
              }))
            }
            className="w-full py-2 text-xs font-bold text-[#111111] border border-[#D4D4D4] rounded-xl hover:bg-[#F5F5F5] cursor-pointer"
          >
            Reset Layout
          </button>
        </div>
      );
    }

    // Export Tab
    return (
      <div className="p-3 space-y-4 overflow-y-auto h-full">
        <div className="p-3 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] space-y-2.5">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#E31E24]" />
            <span className="text-xs font-extrabold text-[#111111]">Vector A4 PDF Export</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['portrait-a4', '1 Page / Sheet (Portrait)'],
                ['two-up-landscape', '2 Pages / Sheet (Landscape)'],
              ] as const
            ).map(([mode, label]) => {
              const active = (ps.printSheetMode ?? 'portrait-a4') === mode;
              return (
                <button
                  type="button"
                  key={mode}
                  onClick={() =>
                    commitProject((p) => ({
                      ...p,
                      pageSettings: { ...p.pageSettings, printSheetMode: mode },
                    }))
                  }
                  className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    active
                      ? 'bg-[#111111] text-white border-[#111111]'
                      : 'bg-white border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              title="A4 Print Preview (210 × 297 mm)"
              aria-label="A4 Print Preview"
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 min-h-[36px] rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[#111111] text-xs font-bold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#E31E24]" />
              <span className="hidden sm:inline">Preview</span>
            </button>
            <button
              type="button"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExportPdf(false)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Download PDF
            </button>
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-lg bg-white border border-[#111111] hover:bg-[#F5F5F5] text-[#111111] text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Preview / Print
            </button>
          </div>
          <button
            type="button"
            disabled={Boolean(exportBusy)}
            onClick={handleSharePdf}
            className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-white border border-[#D4D4D4] hover:border-[#111111] text-[#111111] text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" /> Share / Copy PDF Link
          </button>
          {lastPdfExport && (
            <div className="text-[11px] bg-white border border-[#111111] rounded-lg p-2 space-y-1">
              <div className="font-bold text-[#111111] flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-[#E31E24]" /> {lastPdfExport.fileName}
              </div>
              <div className="text-[#525252]">
                {lastPdfExport.pageCount} pages · Fonts: {lastPdfExport.uniqueFonts.slice(0, 3).join(', ') || 'Embedded'}
              </div>
            </div>
          )}
        </div>

        <div className="p-3 rounded-xl border border-[#E5E5E5] bg-white space-y-2.5">
          <div className="flex items-center gap-2">
            <FileImage className="w-4 h-4 text-[#E31E24]" />
            <span className="text-xs font-extrabold text-[#111111]">Ultra-HD PNG Pages Export</span>
          </div>
          <p className="text-[11px] text-[#525252]">
            Renders every A4 PDF page directly to lossless PNG (`Page_01.png`, `Page_02.png`, ...).
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {([150, 300, 600] as const).map((d) => (
              <button
                key={d}
                onClick={() => setExportDpi(d)}
                className={`py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  exportDpi === d
                    ? 'bg-[#E31E24] text-white border-[#E31E24]'
                    : 'bg-[#FAFAFA] border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
                }`}
              >
                {d} DPI
              </button>
            ))}
          </div>
          <button
            disabled={Boolean(exportBusy)}
            onClick={handleExportPng}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#111111] hover:bg-[#262626] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Render PNG Pages ({exportDpi} DPI)
          </button>

          {lastPngExport && (
            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={() => triggerClientDownload(lastPngExport.bundleZipBlob, lastPngExport.bundleZipFileName)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#E31E24] text-white text-xs font-bold hover:bg-[#C8191E] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Complete PDF + PNG ZIP ({lastPngExport.pageCount}p)
              </button>
              <button
                type="button"
                onClick={() => triggerClientDownload(lastPngExport.pngZipBlob, lastPngExport.pngZipFileName)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-[#FEF2F2] text-[#E31E24] border border-[#FECACA] text-xs font-bold hover:bg-[#FEE2E2] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download All ({lastPngExport.pageCount} PNGs ZIP)
              </button>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {lastPngExport.pages.map((pg) => (
                  <button
                    type="button"
                    key={pg.pageNumber}
                    onClick={() => triggerClientDownload(pg.blob, pg.fileName)}
                    className="w-full flex items-center justify-between text-[11px] px-2 py-1 rounded bg-[#FAFAFA] hover:bg-[#FEF2F2] border border-[#E5E5E5] cursor-pointer"
                  >
                    <span className="font-bold text-[#111111]">{pg.fileName}</span>
                    <span className="text-[#525252]">
                      {pg.widthPx}×{pg.heightPx}px
                    </span>
                  </button>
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

  const printPreviewProject = useMemo(
    () => ({
      ...project,
      pageSettings: {
        ...project.pageSettings,
        paperSize: 'A4' as const,
        widthMm: 210,
        heightMm: 297,
        orientation: 'portrait' as const,
        showGrid: false,
      },
    }),
    [project]
  );

  const isTwoUpLandscape = (project.pageSettings.printSheetMode ?? 'portrait-a4') === 'two-up-landscape';

  const landscapePairs = useMemo(() => {
    const pagesList = layout.pages;
    const pairs: Array<[typeof pagesList[number], (typeof pagesList)[number] | null]> = [];
    for (let i = 0; i < pagesList.length; i += 2) {
      pairs.push([pagesList[i], pagesList[i + 1] ?? null]);
    }
    return pairs;
  }, [layout]);

  const computedPrintZoom = useMemo(() => {
    if (typeof printPreviewZoom === 'number') return printPreviewZoom;
    const pad = printContainerWidth < 640 ? 24 : 56;
    const targetSheetWidthPx = isTwoUpLandscape ? 1122.5 : 793.7;
    return Math.max(0.24, Math.min(1.05, (printContainerWidth - pad) / targetSheetWidthPx));
  }, [printPreviewZoom, printContainerWidth, isTwoUpLandscape]);

  const renderLandscapeTwoUpSheet = (
    leftPage: (typeof layout.pages)[number],
    rightPage: (typeof layout.pages)[number] | null,
    sheetZoom: number
  ) => {
    const halfScale = 0.6738;
    const sheetW = 1122.5;
    const sheetH = 793.7;
    return (
      <div
        style={{
          width: `${sheetW * sheetZoom}px`,
          height: `${sheetH * sheetZoom}px`,
          position: 'relative',
          flexShrink: 0,
        }}
        className="ring-1 ring-neutral-300 bg-white overflow-hidden"
      >
        <div
          style={{
            width: '297mm',
            height: '210mm',
            padding: '4mm',
            boxSizing: 'border-box',
            backgroundColor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            transform: `scale(${sheetZoom})`,
            transformOrigin: 'top left',
          }}
        >
          <div style={{ width: '141.5mm', height: '202mm', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <A4PagePreview
              project={printPreviewProject}
              layout={layout}
              page={leftPage}
              zoom={halfScale}
              selectedEntryId={null}
            />
          </div>
          <div
            aria-hidden="true"
            style={{
              width: '6mm',
              height: '202mm',
              display: 'flex',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <div style={{ width: '0.5px', height: '100%', backgroundColor: '#000000' }} />
          </div>
          <div style={{ width: '141.5mm', height: '202mm', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {rightPage ? (
              <A4PagePreview
                project={printPreviewProject}
                layout={layout}
                page={rightPage}
                zoom={halfScale}
                selectedEntryId={null}
              />
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
    <div className="h-dvh flex flex-col bg-[#EBEBEB] text-[#111111] overflow-hidden am-no-print">
      {/* Top Studio Bar */}
      <header className="bg-white border-b border-[#E5E5E5] shrink-0 shadow-xs">
        <div className="h-1 w-full bg-[#E31E24]" aria-hidden="true" />
        <div className="h-14 px-2 sm:px-3 lg:px-4 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
            <Link
              href="/"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5E5E5] hover:border-[#111111] text-[#111111] transition-colors shrink-0"
              title="Back to Apna Micro Dashboard"
              aria-label="Back to Apna Micro Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="hidden sm:flex shrink-0">
              <BrandMark variant="symbol" compact />
            </div>
            <div className="min-w-0 flex-1">
              <input
                aria-label="Project title"
                value={project.title}
                onChange={(e) => commitProject((p) => ({ ...p, title: e.target.value }))}
                className="bg-transparent text-sm font-extrabold text-[#111111] focus:bg-[#FAFAFA] border border-transparent focus:border-[#E31E24] rounded px-1.5 py-0.5 outline-none w-full max-w-[130px] sm:max-w-[260px] truncate"
              />
              <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-[#525252] px-1.5 whitespace-nowrap overflow-hidden text-ellipsis">
                <span className="hidden xs:inline font-bold text-[#E31E24]">Apna Micro ·</span>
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
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIdx >= history.length - 1}
              title="Redo"
              aria-label="Redo"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-lg border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] disabled:opacity-40 cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => saveProjectToServer()}
              disabled={saving}
              aria-label="Save project"
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[36px] rounded-xl text-xs font-bold cursor-pointer ${
                dirty
                  ? 'bg-[#111111] hover:bg-[#262626] text-white'
                  : 'bg-[#F5F5F5] border border-[#D4D4D4] text-[#111111] hover:border-[#111111]'
              }`}
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E31E24]" /> : <Save className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {autoSaveActive ? 'Auto-saving...' : dirty ? 'Save*' : 'Saved'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              title="Share PDF"
              aria-label="Share PDF"
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(true)}
              title="A4 Print Preview (210 × 297 mm)"
              aria-label="A4 Print Preview"
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 min-h-[36px] rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[#111111] text-xs font-bold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-[#E31E24]" />
              <span className="hidden sm:inline">Preview</span>
            </button>
            <button
              type="button"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExportPdf(false)}
              aria-label="Export PDF"
              className="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 min-h-[36px] rounded-xl bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* Status / Error Banner */}
      {(statusMsg || errorMsg || exportBusy) && (
        <div
          role={errorMsg ? 'alert' : 'status'}
          className={`px-4 py-1.5 text-xs font-bold flex items-center justify-between shrink-0 ${
            errorMsg
              ? 'bg-[#FEF2F2] text-[#E31E24] border-b border-[#FECACA]'
              : exportBusy
                ? 'bg-[#111111] text-white border-b border-[#111111]'
                : 'bg-white text-[#111111] border-b border-[#111111]'
          }`}
        >
          <span className="flex items-center gap-2">
            {exportBusy && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E31E24]" />}
            {errorMsg || exportBusy || statusMsg}
          </span>
          <button
            onClick={() => {
              setStatusMsg(null);
              setErrorMsg(null);
            }}
            aria-label="Close status message"
            className="cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Pane Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* LEFT PANEL (Desktop) */}
        <aside className="hidden lg:flex w-80 xl:w-96 flex-col bg-white border-r border-[#E5E5E5] shrink-0">
          <div className="grid grid-cols-4 border-b border-[#E5E5E5] bg-[#FAFAFA] text-[11px] font-bold">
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
                className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                  leftTab === id
                    ? 'border-[#E31E24] text-[#E31E24] bg-white'
                    : 'border-transparent text-[#525252] hover:text-[#111111]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">{renderLeftPanelContent()}</div>
        </aside>

        {/* CENTER LIVE A4 PREVIEW */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#EBEBEB]">
          {/* Canvas Toolbar */}
          <div className="bg-white border-b border-[#E5E5E5] px-2 sm:px-3 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
            <div className="flex items-center gap-1 sm:gap-1.5 text-xs">
              <button
                type="button"
                disabled={activePageNum <= 1}
                onClick={() => setActivePageNum((p) => Math.max(1, p - 1))}
                className="px-2 min-h-[32px] rounded-lg border border-[#D4D4D4] bg-white hover:border-[#111111] disabled:opacity-40 font-bold cursor-pointer"
              >
                Prev
              </button>
              <span className="font-bold text-[#111111] px-1 whitespace-nowrap">
                {activePageNum}/{layout.totalPages}
              </span>
              <button
                type="button"
                disabled={activePageNum >= layout.totalPages}
                onClick={() => setActivePageNum((p) => Math.min(layout.totalPages, p + 1))}
                className="px-2 min-h-[32px] rounded-lg border border-[#D4D4D4] bg-white hover:border-[#111111] disabled:opacity-40 font-bold cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={() => setShowAllPages((v) => !v)}
                className={`px-2 min-h-[32px] rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                  showAllPages ? 'bg-[#E31E24] text-white border-[#E31E24]' : 'bg-white border-[#D4D4D4] text-[#111111]'
                }`}
              >
                {showAllPages ? 'Single' : 'All'}
              </button>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => setPrintPreviewOpen(true)}
                title="Preview how A4 sheet will look when printed"
                className="inline-flex items-center gap-1 px-2 min-h-[32px] rounded-lg border border-[#111111] bg-white hover:bg-[#F5F5F5] text-[#111111] text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
              >
                <Eye className="w-3.5 h-3.5 text-[#E31E24]" />
                <span>Print Preview</span>
              </button>
              <button
                type="button"
                title="Remove Line Space (Ultra-Dense Micro Mode)"
                onClick={() => toggleRemoveLineSpace()}
                className={`px-2 min-h-[32px] rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  project.pageSettings.removeLineSpace
                    ? 'bg-[#E31E24] text-white border-[#E31E24]'
                    : 'bg-white border-[#111111] text-[#111111] hover:bg-[#FEF2F2]'
                }`}
              >
                {project.pageSettings.removeLineSpace ? 'Line Space: OFF' : 'Remove Line Space'}
              </button>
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
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer ${
                  project.pageSettings.showGrid
                    ? 'bg-[#E31E24] text-white border-[#E31E24]'
                    : 'bg-white border-[#D4D4D4] text-[#111111]'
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
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border cursor-pointer ${
                  project.pageSettings.snapToGrid
                    ? 'bg-[#E31E24] text-white border-[#E31E24]'
                    : 'bg-white border-[#D4D4D4] text-[#111111]'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Zoom Out"
                aria-label="Zoom out"
                onClick={() => stepZoom(-0.15)}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D4D4D4] bg-white text-[#111111] hover:border-[#111111] cursor-pointer"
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
                className="text-xs px-1.5 sm:px-2 h-8 border border-[#D4D4D4] rounded-lg bg-white text-[#111111] font-bold max-w-[92px] sm:max-w-none"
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
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#D4D4D4] bg-white text-[#111111] hover:border-[#111111] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Strict Capacity / Overflow Notification Bar */}
          {(layout.hiddenEntries.length > 0 || layout.overflowWarnings.length > 0) && (
            <div className="px-3 py-2 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#111111] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="font-bold text-[#E31E24]">
                {layout.hiddenEntries.length > 0
                  ? layout.capacitySummary
                  : `${layout.overflowWarnings.length} question(s) overflowed available layout space — reduce font size or switch to Continuous Flow mode.`}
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
                    className="px-2.5 py-1 rounded-lg bg-[#E31E24] hover:bg-[#C8191E] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Display Hidden ({layout.hiddenEntries.length})
                  </button>
                )}
                {project.pageSettings.layoutMode === 'strict-single-page' && (
                  <button
                    onClick={() =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, layoutMode: 'multi-page' },
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-white border border-[#111111] hover:bg-[#F5F5F5] text-[#111111] text-[11px] font-bold cursor-pointer"
                  >
                    Use Multi-Page Mode
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Scrollable A4 Viewport */}
          <div
            ref={canvasWrapRef}
            className="flex-1 overflow-auto p-2 sm:p-6 flex flex-col gap-6"
          >
            {visiblePages.map((pg) => (
              <div key={pg.pageNumber} className="mx-auto shrink-0 shadow-sm">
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
        <aside className="hidden lg:flex w-80 flex-col bg-white border-l border-[#E5E5E5] shrink-0">
          <div className="grid grid-cols-4 border-b border-[#E5E5E5] bg-[#FAFAFA] text-[11px] font-bold">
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
                className={`py-2.5 border-b-2 transition-colors cursor-pointer ${
                  rightTab === id
                    ? 'border-[#E31E24] text-[#E31E24] bg-white'
                    : 'border-transparent text-[#525252] hover:text-[#111111]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0">{renderRightPanelContent()}</div>
        </aside>
      </div>

      {/* MOBILE BOTTOM DOCK & ANDROID SHEET (< 1024px) */}
      <div className="lg:hidden bg-white border-t border-[#E5E5E5] shrink-0 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        {mobileSheet !== 'none' && (
          <div
            className={`${
              mobileSheetTall ? 'h-[78dvh]' : 'h-[56dvh]'
            } border-b border-[#E5E5E5] flex flex-col bg-white rounded-t-3xl transition-[height] duration-150`}
          >
            <div className="pt-2 flex justify-center" aria-hidden="true">
              <div className="w-10 h-1 rounded-full bg-[#D4D4D4]" />
            </div>
            <div className="px-3 py-2 bg-[#FAFAFA] border-b border-[#E5E5E5] flex items-center justify-between gap-1.5">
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
                      className={`px-1.5 sm:px-2.5 py-1 rounded-lg text-[10px] sm:text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                        leftTab === id ? 'bg-[#E31E24] text-white' : 'bg-white border border-[#D4D4D4] text-[#111111]'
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                        rightTab === id ? 'bg-[#E31E24] text-white' : 'bg-white border border-[#D4D4D4] text-[#111111]'
                      }`}
                    >
                      {label}
                    </button>
                  ))
                ) : (
                  <span className="text-xs font-extrabold uppercase text-[#111111] px-1">{mobileSheet}</span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSheetTall((v) => !v)}
                  className="px-2 py-1 rounded-md border border-[#D4D4D4] bg-white text-[10px] font-bold text-[#111111] cursor-pointer"
                >
                  {mobileSheetTall ? 'Compact' : 'Expand'}
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSheet('none')}
                  aria-label="Close panel"
                  className="p-1.5 text-[#525252] hover:text-[#E31E24] cursor-pointer"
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
        <div className="grid grid-cols-4 text-[11px] font-bold text-[#111111]">
          <button
            type="button"
            onClick={() => {
              setMobileSheet(mobileSheet === 'qa' ? 'none' : 'qa');
            }}
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileSheet === 'qa' ? 'text-[#E31E24] bg-[#FEF2F2] border-t-2 border-[#E31E24]' : ''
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
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileSheet === 'style' ? 'text-[#E31E24] bg-[#FEF2F2] border-t-2 border-[#E31E24]' : ''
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
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileSheet === 'layout' ? 'text-[#E31E24] bg-[#FEF2F2] border-t-2 border-[#E31E24]' : ''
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
            className={`min-h-[52px] py-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
              mobileSheet === 'export' ? 'text-[#E31E24] bg-[#FEF2F2] border-t-2 border-[#E31E24]' : ''
            }`}
          >
            <Download className="w-4 h-4" /> Export
          </button>
        </div>
      </div>

      {/* AI Combine Multiple Answers Modal */}
      {combineEntryId && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center sm:p-4">
          <div className="bg-white border border-[#E5E5E5] rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[88dvh] flex flex-col shadow-xl">
            <div className="w-10 h-1 bg-[#D4D4D4] rounded-full mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
            <div className="p-4 border-b border-[#E5E5E5] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#111111]">Combine Answers</h3>
                <p className="text-xs text-[#525252]">Merge 2–4 answers into one micro note.</p>
              </div>
              <button onClick={() => setCombineEntryId(null)} className="p-1 text-[#525252] hover:text-[#E31E24] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              {combineInputs.map((val, idx) => (
                <div key={idx}>
                  <label className="text-xs font-bold text-[#111111]">Answer Source {idx + 1}</label>
                  <textarea
                    rows={3}
                    value={val}
                    onChange={(e) =>
                      setCombineInputs((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Paste answer ${idx + 1}...`}
                    className="w-full mt-1 p-2 text-xs border border-[#D4D4D4] rounded-lg bg-white text-[#111111] focus:border-[#E31E24] focus:outline-none"
                  />
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-[#E5E5E5] flex justify-end gap-2">
              <button
                onClick={() => setCombineEntryId(null)}
                className="px-3 py-1.5 text-xs font-bold border border-[#D4D4D4] rounded-lg text-[#111111] hover:bg-[#F5F5F5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={Boolean(aiBusyId)}
                onClick={handleAiCombineSubmit}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-[#E31E24] text-white rounded-lg hover:bg-[#C8191E] disabled:opacity-50 cursor-pointer"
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
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white border border-[#E5E5E5] rounded-2xl w-full max-w-4xl h-[92dvh] sm:h-[88dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFA]">
              <span className="text-sm font-extrabold text-[#111111] flex items-center gap-2">
                <BrandMark variant="symbol" compact />
                Apna Micro · A4 PDF Preview
              </span>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <a
                  href={lastPdfExport?.objectUrl || pdfModalUrl}
                  download={lastPdfExport?.fileName || 'ApnaMicro.pdf'}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </a>
                <a
                  href={pdfModalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D4D4D4] bg-white text-[#111111] text-xs font-bold hover:border-[#111111]"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open Tab
                </a>
                <button
                  type="button"
                  onClick={() => setPdfModalUrl(null)}
                  aria-label="Close PDF preview"
                  className="p-1.5 text-[#525252] hover:text-[#E31E24] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={pdfModalUrl} className="flex-1 w-full border-0" title="PDF Preview" />
          </div>
        </div>
      )}

      {/* Dedicated True A4 Print Preview Modal */}
      {printPreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="A4 Print Preview"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-2 sm:p-4 am-no-print"
        >
          <div className="bg-white border border-[#E5E5E5] rounded-2xl w-full max-w-5xl h-[94dvh] sm:h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-b border-[#E5E5E5] flex flex-wrap items-center justify-between gap-2 bg-[#FAFAFA] shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <BrandMark variant="symbol" compact />
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-[#111111] flex items-center gap-1.5 flex-wrap">
                    <span>Print Preview</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#111111] text-white text-[10px] font-bold">
                      {isTwoUpLandscape ? '2-Up Landscape · 297 × 210 mm' : 'A4 Portrait · 210 × 297 mm'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#525252] truncate">
                    {isTwoUpLandscape
                      ? `${landscapePairs.length} landscape sheet${landscapePairs.length === 1 ? '' : 's'} (${layout.totalPages} A4 pages)`
                      : `${layout.totalPages} A4 sheet${layout.totalPages === 1 ? '' : 's'}`} · {project.pageSettings.columns} Columns · {project.textStyle.fontSize}pt
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-[#D4D4D4] bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, printSheetMode: 'portrait-a4' },
                      }))
                    }
                    className={`px-2 h-7 rounded-md text-[11px] font-bold cursor-pointer ${
                      !isTwoUpLandscape ? 'bg-[#111111] text-white' : 'text-[#111111]'
                    }`}
                  >
                    1-Up Portrait
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitProject((p) => ({
                        ...p,
                        pageSettings: { ...p.pageSettings, printSheetMode: 'two-up-landscape' },
                      }))
                    }
                    className={`px-2 h-7 rounded-md text-[11px] font-bold cursor-pointer ${
                      isTwoUpLandscape ? 'bg-[#E31E24] text-white' : 'text-[#111111]'
                    }`}
                  >
                    2-Up Landscape
                  </button>
                </div>
                <select
                  aria-label="Print preview zoom"
                  value={typeof printPreviewZoom === 'number' ? String(printPreviewZoom) : printPreviewZoom}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPrintPreviewZoom(v === 'fit' ? 'fit' : (Number(v) as 0.5 | 0.75 | 1));
                  }}
                  className="text-xs px-2 h-8 border border-[#D4D4D4] rounded-lg bg-white text-[#111111] font-bold"
                >
                  <option value="fit">Fit A4 Sheet</option>
                  <option value="0.5">50%</option>
                  <option value="0.75">75%</option>
                  <option value="1">100% Actual A4</option>
                </select>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#E31E24] hover:bg-[#C8191E] text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print A4
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportBusy)}
                  onClick={() => handleExportPdf(false)}
                  aria-label="Download PDF"
                  className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[#111111] hover:bg-[#262626] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportBusy)}
                  onClick={() => handleExportPdf(true)}
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-[#D4D4D4] bg-white hover:border-[#111111] text-[#111111] text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Vector PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(false)}
                  aria-label="Close print preview"
                  className="p-1.5 text-[#525252] hover:text-[#E31E24] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              ref={printWrapRef}
              className="flex-1 overflow-auto bg-[#D4D4D4]/75 p-3 sm:p-6 flex flex-col items-center gap-6"
            >
              {isTwoUpLandscape
                ? landscapePairs.map(([leftPg, rightPg], idx) => (
                    <div key={`pair-${idx}`} className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="text-[11px] font-bold text-[#111111] bg-white/95 border border-[#D4D4D4] px-2.5 py-0.5 rounded-full shadow-2xs">
                        Sheet {idx + 1} of {landscapePairs.length} · 2-Up A4 Landscape (Pages {leftPg.pageNumber}
                        {rightPg ? ` + ${rightPg.pageNumber}` : ''})
                      </div>
                      <div className="shadow-xl ring-1 ring-black/15 bg-white">
                        {renderLandscapeTwoUpSheet(leftPg, rightPg, computedPrintZoom)}
                      </div>
                    </div>
                  ))
                : layout.pages.map((pg) => (
                    <div key={pg.pageNumber} className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="text-[11px] font-bold text-[#111111] bg-white/95 border border-[#D4D4D4] px-2.5 py-0.5 rounded-full shadow-2xs">
                        Page {pg.pageNumber} of {layout.totalPages} · A4 Portrait (210 × 297 mm)
                      </div>
                      <div className="shadow-xl ring-1 ring-black/15 bg-white">
                        <A4PagePreview
                          project={printPreviewProject}
                          layout={layout}
                          page={pg}
                          zoom={computedPrintZoom}
                          selectedEntryId={null}
                        />
                      </div>
                    </div>
                  ))}
            </div>
          </div>
        </div>
      )}
    </div>

    {isTwoUpLandscape && (
      <style>{`@media print { @page { size: A4 landscape; margin: 0; } html, body, .am-print-pages { width: 297mm !important; } .am-print-page { width: 297mm !important; height: 210mm !important; } }`}</style>
    )}

    {/* Hidden native-A4 print target rendered cleanly when printing */}
    <div className="hidden print:block am-print-pages">
      {isTwoUpLandscape
        ? landscapePairs.map(([leftPg, rightPg], idx) => (
            <div key={`print-pair-${idx}`} className="am-print-page">
              {renderLandscapeTwoUpSheet(leftPg, rightPg, 1)}
            </div>
          ))
        : layout.pages.map((pg) => (
            <div key={`print-${pg.pageNumber}`} className="am-print-page">
              <A4PagePreview
                project={printPreviewProject}
                layout={layout}
                page={pg}
                zoom={1}
                selectedEntryId={null}
              />
            </div>
          ))}
    </div>
    </>
  );
}
