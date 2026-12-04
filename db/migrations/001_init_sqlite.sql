-- SQLite Schema for Micro Notes Maker & A4 PDF Studio

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT DEFAULT '',
  template_id TEXT NOT NULL DEFAULT 'classic-exam',
  page_settings_json TEXT NOT NULL,
  text_style_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS qa_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  position_order INTEGER NOT NULL DEFAULT 0,
  module_name TEXT DEFAULT '',
  question_number TEXT DEFAULT '',
  title TEXT DEFAULT '',
  question_text TEXT NOT NULL,
  marks INTEGER DEFAULT 8,
  answer_raw TEXT DEFAULT '',
  answer_formatted TEXT DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'manual',
  ai_status TEXT NOT NULL DEFAULT 'none',
  ocr_confidence REAL,
  needs_review INTEGER NOT NULL DEFAULT 0,
  review_note TEXT DEFAULT '',
  style_overrides_json TEXT DEFAULT '{}',
  diagrams_json TEXT DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_qa_project_order ON qa_entries(project_id, position_order);

CREATE TABLE IF NOT EXISTS project_versions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  note TEXT DEFAULT '',
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_versions_project ON project_versions(project_id, version_number DESC);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  is_builtin INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  format TEXT NOT NULL,
  dpi INTEGER DEFAULT 300,
  page_count INTEGER NOT NULL DEFAULT 1,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_path TEXT NOT NULL,
  width INTEGER DEFAULT 0,
  height INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
