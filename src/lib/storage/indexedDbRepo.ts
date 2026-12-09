import { DEFAULT_APP_SETTINGS } from '@/lib/defaults';
import { AppSettings, Project, ProjectVersion, TemplateConfig } from '@/types/micro-notes';

const DB_NAME = 'apna_micro_local_db';
const DB_VERSION = 1;

const STORE_PROJECTS = 'local_projects';
const STORE_DRAFTS = 'local_drafts';
const STORE_TEMPLATES = 'local_templates';
const STORE_SETTINGS = 'local_settings';
const STORE_FILES = 'local_files';

const LEGACY_BYOK_LOCAL_KEY = 'apna_micro_byok_keys_v1';
const BYOK_SESSION_KEY = 'apna_micro_byok_keys_session_v1';

export interface ByokSecrets {
  geminiApiKey?: string;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  anthropicApiKey?: string;
  ollamaBaseUrl?: string;
}

export interface LocalDraftRecord {
  projectId: string;
  userId: string;
  project: Project;
  versions: ProjectVersion[];
  savedAt: string;
  syncPending: boolean;
  syncReason?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
        db.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result || []) as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T) || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listLocalProjects(): Promise<Array<Project & { versions?: ProjectVersion[] }>> {
  try {
    const all = await idbGetAll<Project & { versions?: ProjectVersion[] }>(STORE_PROJECTS);
    return all.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    return [];
  }
}

export async function getLocalProject(
  id: string
): Promise<(Project & { versions?: ProjectVersion[] }) | null> {
  try {
    return await idbGet<Project & { versions?: ProjectVersion[] }>(STORE_PROJECTS, id);
  } catch {
    return null;
  }
}

export async function saveLocalProject(
  project: Project,
  versions: ProjectVersion[] = []
): Promise<Project> {
  const record: Project & { versions: ProjectVersion[] } = {
    ...project,
    entryCount: (project.entries ?? []).length,
    updatedAt: project.updatedAt || new Date().toISOString(),
    versions,
  };
  await idbPut(STORE_PROJECTS, record);
  return record;
}

export async function deleteLocalProject(id: string): Promise<void> {
  await idbDelete(STORE_PROJECTS, id).catch(() => undefined);
  await idbDelete(STORE_DRAFTS, id).catch(() => undefined);
}

export async function savePendingDraft(record: LocalDraftRecord): Promise<void> {
  await idbPut(STORE_DRAFTS, record);
}

export async function getPendingDraft(projectId: string): Promise<LocalDraftRecord | null> {
  try {
    return await idbGet<LocalDraftRecord>(STORE_DRAFTS, projectId);
  } catch {
    return null;
  }
}

export async function clearPendingDraft(projectId: string): Promise<void> {
  await idbDelete(STORE_DRAFTS, projectId).catch(() => undefined);
}

export async function listPendingDrafts(): Promise<LocalDraftRecord[]> {
  try {
    return await idbGetAll<LocalDraftRecord>(STORE_DRAFTS);
  } catch {
    return [];
  }
}

export async function listLocalCustomTemplates(): Promise<TemplateConfig[]> {
  try {
    return await idbGetAll<TemplateConfig>(STORE_TEMPLATES);
  } catch {
    return [];
  }
}

export async function saveLocalCustomTemplate(tpl: TemplateConfig): Promise<void> {
  await idbPut(STORE_TEMPLATES, tpl);
}

export async function getLocalSettings(): Promise<AppSettings> {
  try {
    const rec = await idbGet<{ key: string; value: AppSettings }>(STORE_SETTINGS, 'studio_settings');
    return rec ? { ...DEFAULT_APP_SETTINGS, ...rec.value } : { ...DEFAULT_APP_SETTINGS };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveLocalSettings(settings: AppSettings): Promise<void> {
  const clean = { ...settings };
  delete (clean as Record<string, unknown>).aiSecrets;
  await idbPut(STORE_SETTINGS, { key: 'studio_settings', value: clean });
}

export async function storeLocalFileTemp(id: string, file: File): Promise<void> {
  const buffer = await file.arrayBuffer();
  await idbPut(STORE_FILES, {
    id,
    name: file.name,
    type: file.type,
    size: file.size,
    buffer,
    createdAt: new Date().toISOString(),
  });
}

export async function removeLocalFileTemp(id: string): Promise<void> {
  await idbDelete(STORE_FILES, id).catch(() => undefined);
}

function scrubLegacyLocalByokStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_BYOK_LOCAL_KEY);
  } catch {
    // Ignore storage access errors in restricted modes
  }
}

export function sanitizeByokEndpointUrl(rawUrl: string | undefined, allowLocalHttp = false): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === 'localhost' || host === '127.0.0.1';
    if (parsed.protocol === 'https:') return parsed.toString().replace(/\/+$/, '');
    if (allowLocalHttp && parsed.protocol === 'http:' && isLoopback) {
      return parsed.toString().replace(/\/+$/, '');
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * BYOK API Keys are stored strictly in browser sessionStorage (cleared when the tab/browser closes)
 * and are NEVER written to persistent localStorage or synced to Cloud Firestore.
 */
export function getByokSecrets(): ByokSecrets {
  if (typeof window === 'undefined') return {};
  scrubLegacyLocalByokStorage();
  try {
    const raw = window.sessionStorage.getItem(BYOK_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ByokSecrets;
    return {
      ...parsed,
      openaiBaseUrl: sanitizeByokEndpointUrl(parsed.openaiBaseUrl, false),
      ollamaBaseUrl: sanitizeByokEndpointUrl(parsed.ollamaBaseUrl, true),
    };
  } catch {
    return {};
  }
}

export function saveByokSecrets(patch: Partial<ByokSecrets>): ByokSecrets {
  if (typeof window === 'undefined') return {};
  scrubLegacyLocalByokStorage();
  const prev = getByokSecrets();
  const next: ByokSecrets = { ...prev };
  for (const [k, v] of Object.entries(patch)) {
    const key = k as keyof ByokSecrets;
    if (typeof v === 'string' && v.trim() !== '') {
      if (key === 'openaiBaseUrl') {
        const clean = sanitizeByokEndpointUrl(v, false);
        if (clean) next.openaiBaseUrl = clean;
      } else if (key === 'ollamaBaseUrl') {
        const clean = sanitizeByokEndpointUrl(v, true);
        if (clean) next.ollamaBaseUrl = clean;
      } else {
        next[key] = v.trim();
      }
    } else if (v === '') {
      delete next[key];
    }
  }
  window.sessionStorage.setItem(BYOK_SESSION_KEY, JSON.stringify(next));
  return next;
}

export function clearByokSecrets(): void {
  if (typeof window === 'undefined') return;
  scrubLegacyLocalByokStorage();
  try {
    window.sessionStorage.removeItem(BYOK_SESSION_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function hasAnyByokKey(): boolean {
  const s = getByokSecrets();
  return Boolean(s.geminiApiKey || s.openaiApiKey || s.anthropicApiKey);
}
