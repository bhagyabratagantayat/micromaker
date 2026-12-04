import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import {
  AppSettings,
  ExportRecord,
  PageSettings,
  Project,
  ProjectVersion,
  QAEntry,
  TemplateConfig,
  TextStyleSettings,
} from '@/types/micro-notes';
import {
  BUILTIN_TEMPLATES,
  DEFAULT_APP_SETTINGS,
  DEFAULT_PAGE_SETTINGS,
  DEFAULT_TEXT_STYLE,
} from '@/lib/defaults';

const DATA_DIR = path.join(process.cwd(), 'data');
const STORAGE_DIR = path.join(process.cwd(), 'storage');
const DB_PATH = process.env.SQLITE_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_PATH)
  : path.join(DATA_DIR, 'micromaker.db');

let sqliteDb: Database.Database | null = null;

function ensureDirs() {
  for (const dir of [
    DATA_DIR,
    STORAGE_DIR,
    path.join(STORAGE_DIR, 'exports'),
    path.join(STORAGE_DIR, 'assets'),
    path.join(STORAGE_DIR, 'tmp'),
  ]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

export function getDb(): Database.Database {
  if (sqliteDb) return sqliteDb;
  ensureDirs();
  sqliteDb = new Database(DB_PATH);
  sqliteDb.pragma('journal_mode = WAL');
  sqliteDb.pragma('foreign_keys = ON');

  const migrationPath = path.join(process.cwd(), 'db', 'migrations', '001_init_sqlite.sql');
  if (fs.existsSync(migrationPath)) {
    const sql = fs.readFileSync(migrationPath, 'utf-8');
    sqliteDb.exec(sql);
  }
  // Safe additive column migration for existing SQLite databases
  const qaCols = sqliteDb.prepare(`PRAGMA table_info(qa_entries)`).all() as Array<{ name: string }>;
  if (!qaCols.some((c) => c.name === 'ocr_confidence')) {
    sqliteDb.exec(`ALTER TABLE qa_entries ADD COLUMN ocr_confidence REAL`);
  }
  seedBuiltinTemplates(sqliteDb);
  return sqliteDb;
}

function seedBuiltinTemplates(db: Database.Database) {
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO templates (id, name, description, is_builtin, config_json, created_at)
    VALUES (@id, @name, @description, 1, @configJson, @createdAt)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      description = excluded.description,
      config_json = excluded.config_json
  `);
  const tx = db.transaction(() => {
    for (const tpl of BUILTIN_TEMPLATES) {
      upsert.run({
        id: tpl.id,
        name: tpl.name,
        description: tpl.description,
        configJson: JSON.stringify({
          pageSettings: tpl.pageSettings,
          textStyle: tpl.textStyle,
          previewBadge: tpl.previewBadge,
        }),
        createdAt: now,
      });
    }
  });
  tx();
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapQaRow(row: Record<string, unknown>): QAEntry {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    positionOrder: Number(row.position_order ?? 0),
    moduleName: String(row.module_name ?? ''),
    questionNumber: String(row.question_number ?? ''),
    title: String(row.title ?? ''),
    questionText: String(row.question_text ?? ''),
    marks: Number(row.marks ?? 8),
    answerRaw: String(row.answer_raw ?? ''),
    answerFormatted: String(row.answer_formatted ?? ''),
    sourceType: (row.source_type as QAEntry['sourceType']) || 'manual',
    aiStatus: (row.ai_status as QAEntry['aiStatus']) || 'none',
    ocrConfidence: row.ocr_confidence !== null && row.ocr_confidence !== undefined ? Number(row.ocr_confidence) : null,
    needsReview: Boolean(row.needs_review),
    reviewNote: String(row.review_note ?? ''),
    styleOverrides: safeJson(row.style_overrides_json as string, {}),
    diagrams: safeJson(row.diagrams_json as string, []),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapProjectRow(row: Record<string, unknown>, includeEntries = false): Project {
  const db = getDb();
  const project: Project = {
    id: String(row.id),
    title: String(row.title),
    subject: String(row.subject ?? ''),
    templateId: String(row.template_id ?? 'compact-4col'),
    pageSettings: {
      ...DEFAULT_PAGE_SETTINGS,
      ...safeJson<Partial<PageSettings>>(row.page_settings_json as string, {}),
    },
    textStyle: {
      ...DEFAULT_TEXT_STYLE,
      ...safeJson<Partial<TextStyleSettings>>(row.text_style_json as string, {}),
    },
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };

  if (includeEntries) {
    const rows = db
      .prepare('SELECT * FROM qa_entries WHERE project_id = ? ORDER BY position_order ASC, created_at ASC')
      .all(project.id) as Record<string, unknown>[];
    project.entries = rows.map(mapQaRow);
    project.entryCount = project.entries.length;
  } else if (row.entry_count !== undefined) {
    project.entryCount = Number(row.entry_count);
  }
  return project;
}

export function listProjects(): Project[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM qa_entries q WHERE q.project_id = p.id) as entry_count
       FROM projects p
       ORDER BY p.updated_at DESC`
    )
    .all() as Record<string, unknown>[];
  return rows.map((r) => mapProjectRow(r, false));
}

export function getProject(id: string): Project | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  return mapProjectRow(row, true);
}

export function createProject(input: {
  title: string;
  subject?: string;
  templateId?: string;
  pageSettings?: Partial<PageSettings>;
  textStyle?: Partial<TextStyleSettings>;
  entries?: Array<Partial<QAEntry>>;
}): Project {
  const db = getDb();
  const now = new Date().toISOString();
  const id = uuidv4();
  const settings = getAppSettings();
  const tpl = BUILTIN_TEMPLATES.find((t) => t.id === input.templateId);

  const pageSettings: PageSettings = {
    ...DEFAULT_PAGE_SETTINGS,
    columns: settings.defaultColumns,
    marginTopMm: settings.defaultMarginsMm.top,
    marginRightMm: settings.defaultMarginsMm.right,
    marginBottomMm: settings.defaultMarginsMm.bottom,
    marginLeftMm: settings.defaultMarginsMm.left,
    ...(tpl?.pageSettings ?? {}),
    ...(input.pageSettings ?? {}),
  };

  const textStyle: TextStyleSettings = {
    ...DEFAULT_TEXT_STYLE,
    fontSize: settings.defaultFontSize ?? 13,
    fontFamily: settings.defaultFontFamily,
    ...(tpl?.textStyle ?? {}),
    ...(input.textStyle ?? {}),
  };

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO projects (id, title, subject, template_id, page_settings_json, text_style_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      input.title.trim() || 'Untitled Micro Notes',
      (input.subject ?? '').trim(),
      input.templateId || 'compact-4col',
      JSON.stringify(pageSettings),
      JSON.stringify(textStyle),
      now,
      now
    );

    if (input.entries && input.entries.length > 0) {
      const insertEntry = db.prepare(
        `INSERT INTO qa_entries (
          id, project_id, position_order, module_name, question_number, title, question_text, marks,
          answer_raw, answer_formatted, source_type, ai_status, ocr_confidence, needs_review, review_note,
          style_overrides_json, diagrams_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      input.entries.forEach((e, idx) => {
        insertEntry.run(
          e.id || uuidv4(),
          id,
          e.positionOrder ?? idx,
          e.moduleName ?? '',
          e.questionNumber ?? `Q${idx + 1}`,
          e.title ?? '',
          e.questionText ?? '',
          e.marks ?? 8,
          e.answerRaw ?? '',
          e.answerFormatted ?? e.answerRaw ?? '',
          e.sourceType ?? 'manual',
          e.aiStatus ?? 'none',
          e.ocrConfidence ?? null,
          e.needsReview ? 1 : 0,
          e.reviewNote ?? '',
          JSON.stringify(e.styleOverrides ?? {}),
          JSON.stringify(e.diagrams ?? []),
          now,
          now
        );
      });
    }
  });
  tx();
  return getProject(id)!;
}

export function updateProject(
  id: string,
  patch: {
    title?: string;
    subject?: string;
    templateId?: string;
    pageSettings?: PageSettings;
    textStyle?: TextStyleSettings;
    entries?: QAEntry[];
  }
): Project | null {
  const db = getDb();
  const existing = getProject(id);
  if (!existing) return null;
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE projects SET
        title = ?,
        subject = ?,
        template_id = ?,
        page_settings_json = ?,
        text_style_json = ?,
        updated_at = ?
       WHERE id = ?`
    ).run(
      patch.title ?? existing.title,
      patch.subject ?? existing.subject,
      patch.templateId ?? existing.templateId,
      JSON.stringify(patch.pageSettings ?? existing.pageSettings),
      JSON.stringify(patch.textStyle ?? existing.textStyle),
      now,
      id
    );

    if (patch.entries) {
      db.prepare('DELETE FROM qa_entries WHERE project_id = ?').run(id);
      const insertEntry = db.prepare(
        `INSERT INTO qa_entries (
          id, project_id, position_order, module_name, question_number, title, question_text, marks,
          answer_raw, answer_formatted, source_type, ai_status, ocr_confidence, needs_review, review_note,
          style_overrides_json, diagrams_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      patch.entries.forEach((e, idx) => {
        insertEntry.run(
          e.id || uuidv4(),
          id,
          idx,
          e.moduleName ?? '',
          e.questionNumber ?? `Q${idx + 1}`,
          e.title ?? '',
          e.questionText ?? '',
          Number(e.marks ?? 8),
          e.answerRaw ?? '',
          e.answerFormatted ?? e.answerRaw ?? '',
          e.sourceType ?? 'manual',
          e.aiStatus ?? 'none',
          e.ocrConfidence ?? null,
          e.needsReview ? 1 : 0,
          e.reviewNote ?? '',
          JSON.stringify(e.styleOverrides ?? {}),
          JSON.stringify(e.diagrams ?? []),
          e.createdAt || now,
          now
        );
      });
    }
  });
  tx();
  return getProject(id);
}

export function duplicateProject(id: string): Project | null {
  const src = getProject(id);
  if (!src) return null;
  return createProject({
    title: `${src.title} (Copy)`,
    subject: src.subject,
    templateId: src.templateId,
    pageSettings: src.pageSettings,
    textStyle: src.textStyle,
    entries: (src.entries ?? []).map((e) => ({ ...e, id: uuidv4() })),
  });
}

export function deleteProject(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return res.changes > 0;
}

export function createProjectVersion(projectId: string, note = 'Manual snapshot'): ProjectVersion | null {
  const project = getProject(projectId);
  if (!project) return null;
  const db = getDb();
  const row = db
    .prepare('SELECT COALESCE(MAX(version_number), 0) as max_v FROM project_versions WHERE project_id = ?')
    .get(projectId) as { max_v: number };
  const versionNumber = Number(row.max_v) + 1;
  const id = uuidv4();
  const now = new Date().toISOString();
  const snapshotJson = JSON.stringify(project);
  db.prepare(
    `INSERT INTO project_versions (id, project_id, version_number, note, snapshot_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, projectId, versionNumber, note, snapshotJson, now);
  return { id, projectId, versionNumber, note, snapshotJson, createdAt: now };
}

export function listProjectVersions(projectId: string): ProjectVersion[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM project_versions WHERE project_id = ? ORDER BY version_number DESC LIMIT 30')
    .all(projectId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    versionNumber: Number(r.version_number),
    note: String(r.note ?? ''),
    snapshotJson: String(r.snapshot_json),
    createdAt: String(r.created_at),
  }));
}

export function listTemplates(): TemplateConfig[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM templates ORDER BY is_builtin DESC, created_at DESC').all() as Record<
    string,
    unknown
  >[];
  return rows.map((r) => {
    const cfg = safeJson<{
      pageSettings?: Partial<PageSettings>;
      textStyle?: Partial<TextStyleSettings>;
      previewBadge?: string;
    }>(r.config_json as string, {});
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ''),
      isBuiltin: Boolean(r.is_builtin),
      pageSettings: cfg.pageSettings ?? {},
      textStyle: cfg.textStyle ?? {},
      previewBadge: cfg.previewBadge ?? 'Custom',
    };
  });
}

export function saveCustomTemplate(input: {
  name: string;
  description?: string;
  pageSettings: Partial<PageSettings>;
  textStyle: Partial<TextStyleSettings>;
}): TemplateConfig {
  const db = getDb();
  const id = `tpl-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const previewBadge = `${input.pageSettings.columns ?? 4} Col · ${input.textStyle.fontSize ?? 13}pt`;
  db.prepare(
    `INSERT INTO templates (id, name, description, is_builtin, config_json, created_at)
     VALUES (?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    input.name.trim(),
    (input.description ?? '').trim(),
    JSON.stringify({
      pageSettings: input.pageSettings,
      textStyle: input.textStyle,
      previewBadge,
    }),
    now
  );
  return {
    id,
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    isBuiltin: false,
    pageSettings: input.pageSettings,
    textStyle: input.textStyle,
    previewBadge,
  };
}

export function recordExport(input: {
  projectId: string;
  format: 'pdf' | 'png' | 'zip';
  dpi: number;
  pageCount: number;
  filePath: string;
  fileName: string;
  fileSize: number;
  metadata?: Record<string, unknown>;
}): ExportRecord {
  const db = getDb();
  const id = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO exports (id, project_id, format, dpi, page_count, file_path, file_name, file_size, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.projectId,
    input.format,
    input.dpi,
    input.pageCount,
    input.filePath,
    input.fileName,
    input.fileSize,
    JSON.stringify(input.metadata ?? {}),
    now
  );
  return {
    id,
    projectId: input.projectId,
    format: input.format,
    dpi: input.dpi,
    pageCount: input.pageCount,
    filePath: input.filePath,
    fileName: input.fileName,
    fileSize: input.fileSize,
    metadata: input.metadata ?? {},
    createdAt: now,
  };
}

export function listExports(format?: string): ExportRecord[] {
  const db = getDb();
  const sql = format
    ? `SELECT e.*, p.title as project_title FROM exports e LEFT JOIN projects p ON p.id = e.project_id WHERE e.format = ? ORDER BY e.created_at DESC LIMIT 100`
    : `SELECT e.*, p.title as project_title FROM exports e LEFT JOIN projects p ON p.id = e.project_id ORDER BY e.created_at DESC LIMIT 100`;
  const rows = (format ? db.prepare(sql).all(format) : db.prepare(sql).all()) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    projectId: String(r.project_id),
    projectTitle: String(r.project_title ?? 'Untitled'),
    format: r.format as ExportRecord['format'],
    dpi: Number(r.dpi ?? 300),
    pageCount: Number(r.page_count ?? 1),
    filePath: String(r.file_path),
    fileName: String(r.file_name),
    fileSize: Number(r.file_size ?? 0),
    metadata: safeJson(r.metadata_json as string, {}),
    createdAt: String(r.created_at),
  }));
}

export function getExportById(id: string): ExportRecord | null {
  const db = getDb();
  const r = db.prepare('SELECT * FROM exports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    id: String(r.id),
    projectId: String(r.project_id),
    format: r.format as ExportRecord['format'],
    dpi: Number(r.dpi ?? 300),
    pageCount: Number(r.page_count ?? 1),
    filePath: String(r.file_path),
    fileName: String(r.file_name),
    fileSize: Number(r.file_size ?? 0),
    metadata: safeJson(r.metadata_json as string, {}),
    createdAt: String(r.created_at),
  };
}

export function recordAsset(input: {
  id?: string;
  projectId: string;
  filename: string;
  mimeType: string;
  filePath: string;
  width?: number;
  height?: number;
}) {
  const db = getDb();
  const id = input.id || uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO assets (id, project_id, filename, mime_type, file_path, width, height, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, input.projectId, input.filename, input.mimeType, input.filePath, input.width ?? 0, input.height ?? 0, now);
  return { id, ...input, createdAt: now };
}

export function getAssetById(id: string) {
  const db = getDb();
  return db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as
    | {
        id: string;
        project_id: string;
        filename: string;
        mime_type: string;
        file_path: string;
        width: number;
        height: number;
        created_at: string;
      }
    | undefined;
}

export function getAppSettings(): AppSettings {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('global') as
    | { value_json: string }
    | undefined;
  const parsed = row ? safeJson<Partial<AppSettings>>(row.value_json, {}) : {};
  const secretRow = db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('ai_secrets') as
    | { value_json: string }
    | undefined;
  const secrets = secretRow ? safeJson<Record<string, string>>(secretRow.value_json, {}) : {};
  const hasKey = Boolean(
    process.env.GEMINI_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      secrets.geminiApiKey ||
      secrets.openaiApiKey ||
      secrets.anthropicApiKey
  );
  return {
    ...DEFAULT_APP_SETTINGS,
    ...parsed,
    aiApiKeyConfigured: hasKey,
  };
}

export function saveAppSettings(patch: Partial<AppSettings>): AppSettings {
  const db = getDb();
  const current = getAppSettings();
  const next = { ...current, ...patch };
  delete next.aiApiKeyConfigured;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('global', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(JSON.stringify(next), now);
  return getAppSettings();
}

export function getServerAISecrets(): {
  geminiApiKey: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  anthropicApiKey: string;
  ollamaBaseUrl: string;
} {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('ai_secrets') as
    | { value_json: string }
    | undefined;
  const saved = row ? safeJson<Record<string, string>>(row.value_json, {}) : {};
  return {
    geminiApiKey: process.env.GEMINI_API_KEY || saved.geminiApiKey || '',
    openaiApiKey: process.env.OPENAI_API_KEY || saved.openaiApiKey || '',
    openaiBaseUrl: process.env.OPENAI_BASE_URL || saved.openaiBaseUrl || 'https://api.openai.com/v1',
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || saved.anthropicApiKey || '',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || saved.ollamaBaseUrl || 'http://127.0.0.1:11434',
  };
}

export function checkDatabaseIntegrity(): {
  ok: boolean;
  integrity: string;
  projectsCount: number;
  entriesCount: number;
  exportsCount: number;
} {
  const db = getDb();
  const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  const p = db.prepare('SELECT COUNT(*) as c FROM projects').get() as { c: number };
  const q = db.prepare('SELECT COUNT(*) as c FROM qa_entries').get() as { c: number };
  const e = db.prepare('SELECT COUNT(*) as c FROM exports').get() as { c: number };
  return {
    ok: row.integrity_check === 'ok',
    integrity: row.integrity_check,
    projectsCount: Number(p.c),
    entriesCount: Number(q.c),
    exportsCount: Number(e.c),
  };
}

export async function createDatabaseBackupFile(): Promise<{ filePath: string; fileName: string; fileSize: number }> {
  const db = getDb();
  ensureDirs();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `micromaker-backup-${stamp}.db`;
  const destPath = path.join(STORAGE_DIR, 'tmp', fileName);
  await db.backup(destPath);
  return {
    filePath: destPath,
    fileName,
    fileSize: fs.statSync(destPath).size,
  };
}

export async function restoreDatabaseFromFile(candidateDbPath: string): Promise<{
  restored: boolean;
  projectsCount: number;
  entriesCount: number;
}> {
  // Validate candidate SQLite file in isolation before touching live DB
  const probe = new Database(candidateDbPath, { readonly: true });
  try {
    const check = probe.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
    if (check.integrity_check !== 'ok') {
      throw new Error(`Backup integrity check failed: ${check.integrity_check}`);
    }
    const tables = probe
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all() as Array<{ name: string }>;
    const names = new Set(tables.map((t) => t.name));
    for (const reqTable of ['projects', 'qa_entries', 'templates']) {
      if (!names.has(reqTable)) {
        throw new Error(`Invalid backup database: missing required table "${reqTable}".`);
      }
    }
  } finally {
    probe.close();
  }

  // Create pre-restore safety backup of current database
  if (sqliteDb) {
    const safetyPath = path.join(DATA_DIR, 'micromaker.pre_restore.db');
    await sqliteDb.backup(safetyPath);
    sqliteDb.close();
    sqliteDb = null;
  }

  // Replace live DB cleanly and remove stale WAL/SHM files
  for (const suffix of ['', '-wal', '-shm']) {
    const p = `${DB_PATH}${suffix}`;
    if (suffix && fs.existsSync(p)) fs.unlinkSync(p);
  }
  fs.copyFileSync(candidateDbPath, DB_PATH);

  const info = checkDatabaseIntegrity();
  return {
    restored: info.ok,
    projectsCount: info.projectsCount,
    entriesCount: info.entriesCount,
  };
}

export function saveServerAISecrets(secrets: Record<string, string>) {
  const db = getDb();
  const current = db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get('ai_secrets') as
    | { value_json: string }
    | undefined;
  const prev = current ? safeJson<Record<string, string>>(current.value_json, {}) : {};
  const merged = { ...prev };
  for (const [k, v] of Object.entries(secrets)) {
    if (typeof v === 'string' && v.trim() !== '') {
      merged[k] = v.trim();
    } else if (v === '') {
      delete merged[k];
    }
  }
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('ai_secrets', ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`
  ).run(JSON.stringify(merged), now);
}
