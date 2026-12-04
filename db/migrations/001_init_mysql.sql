-- MySQL 5.7+ / 8.0+ Schema for Micro Notes Maker & A4 PDF Studio

CREATE DATABASE IF NOT EXISTS micromaker CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE micromaker;

CREATE TABLE IF NOT EXISTS projects (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  subject VARCHAR(255) DEFAULT '',
  template_id VARCHAR(64) NOT NULL DEFAULT 'classic-exam',
  page_settings_json LONGTEXT NOT NULL,
  text_style_json LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS qa_entries (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  position_order INT NOT NULL DEFAULT 0,
  module_name VARCHAR(255) DEFAULT '',
  question_number VARCHAR(32) DEFAULT '',
  title VARCHAR(255) DEFAULT '',
  question_text TEXT NOT NULL,
  marks INT DEFAULT 8,
  answer_raw LONGTEXT,
  answer_formatted LONGTEXT,
  source_type VARCHAR(32) NOT NULL DEFAULT 'manual',
  ai_status VARCHAR(32) NOT NULL DEFAULT 'none',
  ocr_confidence DOUBLE DEFAULT NULL,
  needs_review TINYINT(1) NOT NULL DEFAULT 0,
  review_note TEXT,
  style_overrides_json TEXT,
  diagrams_json LONGTEXT,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  INDEX idx_qa_project_order (project_id, position_order),
  CONSTRAINT fk_qa_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_versions (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  version_number INT NOT NULL,
  note VARCHAR(255) DEFAULT '',
  snapshot_json LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL,
  INDEX idx_versions_project (project_id, version_number DESC),
  CONSTRAINT fk_versions_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS templates (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  description TEXT,
  is_builtin TINYINT(1) NOT NULL DEFAULT 0,
  config_json LONGTEXT NOT NULL,
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS exports (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  format VARCHAR(16) NOT NULL,
  dpi INT DEFAULT 300,
  page_count INT NOT NULL DEFAULT 1,
  file_path VARCHAR(512) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  metadata_json TEXT,
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_exports_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assets (
  id VARCHAR(64) PRIMARY KEY,
  project_id VARCHAR(64) NOT NULL,
  filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(128) NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  width INT DEFAULT 0,
  height INT DEFAULT 0,
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_assets_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_settings (
  `key` VARCHAR(128) PRIMARY KEY,
  value_json LONGTEXT NOT NULL,
  updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
