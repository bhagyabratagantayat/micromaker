import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const ROOT = process.cwd();
const DB_PATH = path.join(ROOT, 'data', 'micromaker.db');
const OUT_PATH = path.join(ROOT, 'data', 'sqlite_migration_backup.json');

if (!fs.existsSync(DB_PATH)) {
  console.log('No SQLite database found at', DB_PATH);
  process.exit(0);
}

const db = new Database(DB_PATH, { readonly: true });

function safeJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

const assetRows = db.prepare('SELECT * FROM assets').all();
const assetDataByUrl = {};
for (const a of assetRows) {
  if (a.file_path && fs.existsSync(a.file_path)) {
    const b64 = fs.readFileSync(a.file_path).toString('base64');
    assetDataByUrl[`/api/assets/${a.id}`] = `data:${a.mime_type || 'image/jpeg'};base64,${b64}`;
  }
}

const projectRows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all();
const projects = projectRows.map((row) => {
  const entries = db
    .prepare('SELECT * FROM qa_entries WHERE project_id = ? ORDER BY position_order ASC')
    .all(row.id)
    .map((e) => {
      const diagrams = safeJson(e.diagrams_json, []).map((d) => ({
        ...d,
        url: d.url && assetDataByUrl[d.url] ? assetDataByUrl[d.url] : d.url,
      }));
      return {
        id: e.id,
        projectId: e.project_id,
        positionOrder: Number(e.position_order ?? 0),
        moduleName: e.module_name || '',
        questionNumber: e.question_number || '',
        title: e.title || '',
        questionText: e.question_text || '',
        marks: Number(e.marks ?? 8),
        answerRaw: e.answer_raw || '',
        answerFormatted: e.answer_formatted || '',
        sourceType: e.source_type || 'manual',
        aiStatus: e.ai_status || 'none',
        ocrConfidence: e.ocr_confidence ?? null,
        needsReview: Boolean(e.needs_review),
        reviewNote: e.review_note || '',
        styleOverrides: safeJson(e.style_overrides_json, {}),
        diagrams,
        createdAt: e.created_at,
        updatedAt: e.updated_at,
      };
    });

  const versions = db
    .prepare('SELECT * FROM project_versions WHERE project_id = ? ORDER BY version_number DESC')
    .all(row.id)
    .map((v) => ({
      id: v.id,
      projectId: v.project_id,
      versionNumber: Number(v.version_number),
      note: v.note || '',
      snapshotJson: v.snapshot_json,
      createdAt: v.created_at,
    }));

  return {
    id: row.id,
    title: row.title,
    subject: row.subject || '',
    templateId: row.template_id || 'compact-4col',
    pageSettings: safeJson(row.page_settings_json, {}),
    textStyle: safeJson(row.text_style_json, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    entryCount: entries.length,
    entries,
    versions,
  };
});

const backup = {
  schemaVersion: 1,
  source: 'sqlite_micromaker_db',
  exportedAt: new Date().toISOString(),
  projects,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(backup, null, 2), 'utf8');
console.log(`Exported ${projects.length} project(s) and ${Object.keys(assetDataByUrl).length} asset(s) to ${OUT_PATH}`);
db.close();
