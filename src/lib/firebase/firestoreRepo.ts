import {
  collection,
  doc,
  DocumentData,
  FirestoreError,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  setDoc,
  startAfter,
  where,
  writeBatch,
} from 'firebase/firestore';
import { v4 as uuidv4 } from 'uuid';
import {
  BUILTIN_TEMPLATES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_PAGE_SETTINGS,
  DEFAULT_TEXT_STYLE,
} from '@/lib/defaults';
import { getFirebaseDb } from '@/lib/firebase/config';
import {
  clearPendingDraft,
  deleteLocalProject,
  getLocalProject,
  getLocalSettings,
  listLocalCustomTemplates,
  listLocalProjects,
  saveLocalCustomTemplate,
  saveLocalProject,
  saveLocalSettings,
  savePendingDraft,
} from '@/lib/storage/indexedDbRepo';
import {
  AppSettings,
  PageSettings,
  Project,
  ProjectVersion,
  QAEntry,
  TemplateConfig,
  TextStyleSettings,
} from '@/types/micro-notes';

const MAX_FIRESTORE_DOC_BYTES = 850_000;

export class FirestoreQuotaOrOfflineError extends Error {
  code: string;
  savedLocally: boolean;
  constructor(message: string, code: string, savedLocally = true) {
    super(message);
    this.name = 'FirestoreQuotaOrOfflineError';
    this.code = code;
    this.savedLocally = savedLocally;
  }
}

export function mapFirestoreError(err: unknown): { code: string; message: string; isQuotaOrOffline: boolean } {
  const code = (err as Partial<FirestoreError>)?.code || 'unknown';
  switch (code) {
    case 'resource-exhausted':
      return {
        code,
        message:
          'Firebase Spark daily Firestore quota reached. Your edits have been preserved locally in browser IndexedDB.',
        isQuotaOrOffline: true,
      };
    case 'unavailable':
    case 'deadline-exceeded':
      return {
        code,
        message:
          'You appear offline or Firestore is temporarily unreachable. Changes were saved locally and can sync once back online.',
        isQuotaOrOffline: true,
      };
    case 'permission-denied':
      return {
        code,
        message:
          'Firestore permission denied. Verify you are signed in and Firestore Security Rules are deployed.',
        isQuotaOrOffline: false,
      };
    case 'failed-precondition':
      return {
        code,
        message:
          'Firestore requires an index or initialization in Firebase Console. Your project was saved locally.',
        isQuotaOrOffline: true,
      };
    default: {
      const msg = err instanceof Error ? err.message : 'Firestore operation failed.';
      const isSuspended = /CONSUMER_SUSPENDED|API_KEY_SERVICE_BLOCKED/i.test(msg);
      const isDisabled = isSuspended || /Cloud Firestore API|has not been used|disabled|403/i.test(msg);
      return {
        code,
        message: isSuspended
          ? 'Firebase project "apnamicro" is suspended (CONSUMER_SUSPENDED) awaiting Google Cloud appeal. Your changes are saved locally.'
          : isDisabled
            ? 'Cloud Firestore API is unavailable on project apnamicro. Changes are saved locally in your browser.'
            : msg,
        isQuotaOrOffline: isDisabled,
      };
    }
  }
}

function buildProjectDefaults(input: {
  id?: string;
  title: string;
  subject?: string;
  templateId?: string;
  pageSettings?: Partial<PageSettings>;
  textStyle?: Partial<TextStyleSettings>;
  entries?: Partial<QAEntry>[];
}): Project {
  const now = new Date().toISOString();
  const id = input.id || uuidv4();
  const tpl = BUILTIN_TEMPLATES.find((t) => t.id === input.templateId) || BUILTIN_TEMPLATES[0];

  const pageSettings: PageSettings = {
    ...DEFAULT_PAGE_SETTINGS,
    ...tpl.pageSettings,
    ...(input.pageSettings || {}),
  };
  const textStyle: TextStyleSettings = {
    ...DEFAULT_TEXT_STYLE,
    ...tpl.textStyle,
    ...(input.textStyle || {}),
  };

  const entries: QAEntry[] = (input.entries || []).map((e, idx) => ({
    id: e.id || uuidv4(),
    projectId: id,
    positionOrder: idx,
    moduleName: e.moduleName || '',
    questionNumber: e.questionNumber || `Q${idx + 1}`,
    title: e.title || '',
    questionText: e.questionText || 'Untitled question',
    marks: Number(e.marks ?? 8),
    answerRaw: e.answerRaw || '',
    answerFormatted: e.answerFormatted || e.answerRaw || '',
    sourceType: e.sourceType || 'manual',
    aiStatus: e.aiStatus || 'none',
    ocrConfidence: e.ocrConfidence ?? null,
    needsReview: Boolean(e.needsReview),
    reviewNote: e.reviewNote || '',
    styleOverrides: e.styleOverrides || {},
    diagrams: e.diagrams || [],
    createdAt: e.createdAt || now,
    updatedAt: e.updatedAt || now,
  }));

  return {
    id,
    title: input.title.trim().slice(0, 200) || 'Untitled Micro Notes',
    subject: (input.subject || '').slice(0, 200),
    templateId: tpl.id,
    pageSettings,
    textStyle,
    createdAt: now,
    updatedAt: now,
    entryCount: entries.length,
    entries,
  };
}

export interface PaginatedProjectsResult {
  projects: Project[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
  source: 'firestore' | 'local';
  warning?: string;
}

export async function listProjectsPaginated(
  uid: string | null,
  pageSize = 12,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null
): Promise<PaginatedProjectsResult> {
  if (!uid) {
    const local = await listLocalProjects();
    return { projects: local, nextCursor: null, hasMore: false, source: 'local' };
  }

  try {
    const db = getFirebaseDb();
    const baseCol = collection(db, 'projects');
    const q = cursor
      ? query(
          baseCol,
          where('userId', '==', uid),
          orderBy('updatedAt', 'desc'),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(baseCol, where('userId', '==', uid), orderBy('updatedAt', 'desc'), limit(pageSize));

    const snap = await getDocs(q);
    const projects: Project[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || 'Untitled Micro Notes'),
        subject: String(data.subject || ''),
        templateId: String(data.templateId || 'compact-4col'),
        pageSettings: { ...DEFAULT_PAGE_SETTINGS, ...(data.pageSettings || {}) },
        textStyle: { ...DEFAULT_TEXT_STYLE, ...(data.textStyle || {}) },
        createdAt: String(data.createdAt || ''),
        updatedAt: String(data.updatedAt || ''),
        entryCount: Number(data.entryCount ?? 0),
      };
    });

    const nextCursor = snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null;
    return {
      projects,
      nextCursor,
      hasMore: Boolean(nextCursor),
      source: 'firestore',
    };
  } catch (err) {
    const mapped = mapFirestoreError(err);
    const local = await listLocalProjects();
    return {
      projects: local,
      nextCursor: null,
      hasMore: false,
      source: 'local',
      warning: mapped.message,
    };
  }
}

export async function loadProjectWorkspace(
  uid: string | null,
  projectId: string
): Promise<{
  project: Project | null;
  versions: ProjectVersion[];
  source: 'firestore' | 'local';
  warning?: string;
}> {
  if (!uid) {
    const local = await getLocalProject(projectId);
    if (!local) return { project: null, versions: [], source: 'local' };
    return {
      project: local,
      versions: local.versions || [],
      source: 'local',
    };
  }

  try {
    const db = getFirebaseDb();
    const [projSnap, docSnap] = await Promise.all([
      getDoc(doc(db, 'projects', projectId)),
      getDoc(doc(db, 'documents', projectId)),
    ]);

    if (!projSnap.exists()) {
      const local = await getLocalProject(projectId);
      if (local) {
        return { project: local, versions: local.versions || [], source: 'local' };
      }
      return { project: null, versions: [], source: 'firestore' };
    }

    const pData = projSnap.data();
    if (pData.userId !== uid) {
      throw new Error('Access denied: this project belongs to another user.');
    }

    const dData = docSnap.exists() ? docSnap.data() : { entries: [], versions: [] };
    const project: Project = {
      id: projSnap.id,
      title: String(pData.title || 'Untitled Micro Notes'),
      subject: String(pData.subject || ''),
      templateId: String(pData.templateId || 'compact-4col'),
      pageSettings: { ...DEFAULT_PAGE_SETTINGS, ...(pData.pageSettings || {}) },
      textStyle: { ...DEFAULT_TEXT_STYLE, ...(pData.textStyle || {}) },
      createdAt: String(pData.createdAt || ''),
      updatedAt: String(pData.updatedAt || ''),
      entryCount: Array.isArray(dData.entries) ? dData.entries.length : Number(pData.entryCount ?? 0),
      entries: Array.isArray(dData.entries) ? (dData.entries as QAEntry[]) : [],
    };
    const versions = Array.isArray(dData.versions) ? (dData.versions as ProjectVersion[]) : [];

    // Mirror locally so offline editing always works seamlessly
    await saveLocalProject(project, versions).catch(() => undefined);
    return { project, versions, source: 'firestore' };
  } catch (err) {
    const mapped = mapFirestoreError(err);
    const local = await getLocalProject(projectId);
    if (local) {
      return {
        project: local,
        versions: local.versions || [],
        source: 'local',
        warning: mapped.message,
      };
    }
    throw new Error(mapped.message);
  }
}

export async function createWorkspaceProject(
  uid: string | null,
  input: Parameters<typeof buildProjectDefaults>[0]
): Promise<{ project: Project; source: 'firestore' | 'local'; warning?: string }> {
  const project = buildProjectDefaults(input);
  await saveLocalProject(project, []);

  if (!uid) {
    return { project, source: 'local' };
  }

  try {
    await persistProjectToFirestore(uid, project, []);
    return { project, source: 'firestore' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Saved locally';
    return { project, source: 'local', warning: msg };
  }
}

function estimateUtf8Bytes(obj: unknown): number {
  const json = JSON.stringify(obj);
  return new TextEncoder().encode(json).length;
}

export async function persistProjectToFirestore(
  uid: string,
  project: Project,
  versions: ProjectVersion[] = []
): Promise<void> {
  const entries = (project.entries ?? []).map((e, idx) => ({ ...e, projectId: project.id, positionOrder: idx }));
  const trimmedVersions = versions.slice(0, 10);
  const now = new Date().toISOString();

  const docPayload = {
    id: project.id,
    projectId: project.id,
    userId: uid,
    entries,
    versions: trimmedVersions,
    updatedAt: now,
  };

  const payloadBytes = estimateUtf8Bytes(docPayload);
  if (payloadBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new FirestoreQuotaOrOfflineError(
      `Document size (${Math.round(payloadBytes / 1024)} KB) exceeds safe Firestore 850 KB limit (often caused by large embedded images). Saved locally in browser IndexedDB; download a JSON backup or resize attached diagrams.`,
      'doc-too-large',
      true
    );
  }

  const db = getFirebaseDb();
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'projects', project.id),
    {
      id: project.id,
      userId: uid,
      title: (project.title || 'Untitled Micro Notes').slice(0, 200),
      subject: (project.subject || '').slice(0, 200),
      templateId: project.templateId || 'compact-4col',
      pageSettings: project.pageSettings,
      textStyle: project.textStyle,
      entryCount: entries.length,
      createdAt: project.createdAt || now,
      updatedAt: now,
    },
    { merge: true }
  );

  batch.set(doc(db, 'documents', project.id), docPayload);

  try {
    await batch.commit();
    await clearPendingDraft(project.id);
  } catch (err) {
    const mapped = mapFirestoreError(err);
    await savePendingDraft({
      projectId: project.id,
      userId: uid,
      project: { ...project, entries, updatedAt: now },
      versions: trimmedVersions,
      savedAt: now,
      syncPending: true,
      syncReason: mapped.message,
    });
    throw new FirestoreQuotaOrOfflineError(mapped.message, mapped.code, true);
  }
}

export async function saveWorkspaceProject(
  uid: string | null,
  project: Project,
  versions: ProjectVersion[] = []
): Promise<{ project: Project; warning?: string }> {
  const updated: Project = {
    ...project,
    entryCount: (project.entries ?? []).length,
    updatedAt: new Date().toISOString(),
  };
  await saveLocalProject(updated, versions);

  if (!uid) {
    return { project: updated };
  }

  try {
    await persistProjectToFirestore(uid, updated, versions);
    return { project: updated };
  } catch (err) {
    return {
      project: updated,
      warning: err instanceof Error ? err.message : 'Saved locally; Firestore sync deferred.',
    };
  }
}

export async function deleteWorkspaceProject(uid: string | null, projectId: string): Promise<void> {
  await deleteLocalProject(projectId);
  if (!uid) return;
  try {
    const db = getFirebaseDb();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'projects', projectId));
    batch.delete(doc(db, 'documents', projectId));
    await batch.commit();
  } catch (err) {
    const mapped = mapFirestoreError(err);
    if (!mapped.isQuotaOrOffline) throw new Error(mapped.message);
  }
}

export async function duplicateWorkspaceProject(
  uid: string | null,
  projectId: string
): Promise<{ project: Project | null; warning?: string }> {
  const loaded = await loadProjectWorkspace(uid, projectId);
  if (!loaded.project) return { project: null };
  return createWorkspaceProject(uid, {
    title: `${loaded.project.title} (Copy)`,
    subject: loaded.project.subject,
    templateId: loaded.project.templateId,
    pageSettings: loaded.project.pageSettings,
    textStyle: loaded.project.textStyle,
    entries: (loaded.project.entries || []).map((e) => ({ ...e, id: uuidv4() })),
  });
}

export async function loadUserTemplates(): Promise<TemplateConfig[]> {
  const custom = await listLocalCustomTemplates();
  return [...custom, ...BUILTIN_TEMPLATES];
}

export async function createCustomTemplate(input: {
  name: string;
  description?: string;
  pageSettings: Partial<PageSettings>;
  textStyle: Partial<TextStyleSettings>;
}): Promise<TemplateConfig> {
  const tpl: TemplateConfig = {
    id: `custom-${uuidv4().slice(0, 8)}`,
    name: input.name.trim().slice(0, 100),
    description: (input.description || 'Custom user template').slice(0, 300),
    isBuiltin: false,
    previewBadge: `${input.pageSettings.columns || 4} Col · ${input.textStyle.fontSize || 9}pt`,
    pageSettings: input.pageSettings,
    textStyle: input.textStyle,
  };
  await saveLocalCustomTemplate(tpl);
  return tpl;
}

export async function loadUserSettings(uid: string | null): Promise<AppSettings> {
  const local = await getLocalSettings();
  if (!uid) return local;
  try {
    const db = getFirebaseDb();
    const snap = await getDoc(doc(db, 'userSettings', uid));
    if (!snap.exists()) return local;
    const data = snap.data();
    return {
      ...DEFAULT_APP_SETTINGS,
      ...local,
      ...(data.settings || {}),
    };
  } catch {
    return local;
  }
}

export async function persistUserSettings(uid: string | null, settings: AppSettings): Promise<AppSettings> {
  const clean: AppSettings = {
    defaultPaperSize: 'A4',
    defaultFontSize: Math.min(24, Math.max(7, Number(settings.defaultFontSize || 9))),
    defaultFontFamily: settings.defaultFontFamily || 'times',
    defaultColumns: ([1, 2, 3, 4].includes(Number(settings.defaultColumns))
      ? Number(settings.defaultColumns)
      : 4) as 1 | 2 | 3 | 4,
    defaultMarginsMm: settings.defaultMarginsMm || DEFAULT_APP_SETTINGS.defaultMarginsMm,
    defaultDpi: ([150, 300, 600].includes(Number(settings.defaultDpi))
      ? Number(settings.defaultDpi)
      : 300) as 150 | 300 | 600,
    pdfQuality: settings.pdfQuality || 'print',
    pngQuality: settings.pngQuality || 'lossless',
    aiProvider: settings.aiProvider || 'auto',
    aiModel: settings.aiModel || '',
    theme: settings.theme || 'blue-white',
    studentName: (settings.studentName || '').slice(0, 120),
  };

  await saveLocalSettings(clean);
  if (uid) {
    try {
      const db = getFirebaseDb();
      await setDoc(
        doc(db, 'userSettings', uid),
        {
          uid,
          settings: clean,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch {
      // Preserved in IndexedDB locally
    }
  }
  return clean;
}

export async function exportWorkspaceBackupJson(uid: string | null): Promise<{
  fileName: string;
  jsonString: string;
  projectCount: number;
}> {
  const local = await listLocalProjects();
  const fullProjects: Array<Project & { versions?: ProjectVersion[] }> = [];

  if (uid) {
    const listed = await listProjectsPaginated(uid, 50);
    const seen = new Set<string>();
    for (const p of listed.projects) {
      seen.add(p.id);
      const loaded = await loadProjectWorkspace(uid, p.id).catch(() => null);
      if (loaded?.project) {
        fullProjects.push({ ...loaded.project, versions: loaded.versions });
      }
    }
    for (const lp of local) {
      if (!seen.has(lp.id)) fullProjects.push(lp);
    }
  } else {
    fullProjects.push(...local);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return {
    fileName: `apnamicro-backup-${stamp}.json`,
    projectCount: fullProjects.length,
    jsonString: JSON.stringify(
      {
        schemaVersion: 1,
        app: 'Apna Micro',
        exportedAt: new Date().toISOString(),
        projects: fullProjects,
      },
      null,
      2
    ),
  };
}

export async function importWorkspaceBackupJson(
  rawText: string,
  uid: string | null
): Promise<{ importedCount: number; syncedToFirestore: number; warnings: string[] }> {
  const parsed = JSON.parse(rawText) as {
    projects?: Array<Partial<Project> & { versions?: ProjectVersion[] }>;
  };
  if (!parsed || !Array.isArray(parsed.projects)) {
    throw new Error('Invalid backup JSON format: missing "projects" array.');
  }

  let importedCount = 0;
  let syncedToFirestore = 0;
  const warnings: string[] = [];

  for (const item of parsed.projects) {
    if (!item || typeof item.title !== 'string') continue;
    const res = await createWorkspaceProject(uid, {
      id: item.id,
      title: item.title,
      subject: item.subject || '',
      templateId: item.templateId || 'compact-4col',
      pageSettings: item.pageSettings,
      textStyle: item.textStyle,
      entries: item.entries || [],
    });
    importedCount++;
    if (res.source === 'firestore') {
      syncedToFirestore++;
    } else if (res.warning) {
      warnings.push(`${item.title}: ${res.warning}`);
    }
  }

  return { importedCount, syncedToFirestore, warnings };
}
