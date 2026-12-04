# Micro Notes Maker & A4 PDF Studio (v1.0.0)

An AI-powered web studio that converts examination questions, existing answers, question banks, and scanned bilingual (English & Hindi) study PDFs into compact, print-ready A4 Micro Notes with live column layout control, genuine vector PDF export, and Ultra-HD (150 / 300 / 600 DPI) PNG rendering.

---

## Screenshots

| Dashboard | Desktop A4 Studio |
| :---: | :---: |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Desktop Editor](docs/screenshots/desktop_editor.png) |

| Mobile Responsive Editor | Compact 4-Column A4 Export |
| :---: | :---: |
| ![Mobile Editor](docs/screenshots/mobile_editor.png) | ![Four-Column Export](docs/screenshots/four_column_export.png) |

---

## Key Features

- **Multi-Modal Input & Bilingual OCR**:
  - Manual structured Q&A editor with drag-and-drop reordering, duplicate, delete, and diagram attachments (image upload + sanitized inline vector SVG diagrams).
  - **Vector PDF Import** (extracts questions, numbering, marks sections, and subjects).
  - **Scanned & Mixed PDF / Image OCR** (column-aware ink-projection slicer + Tesseract 5 `eng+hin` OCR, confidence badges, uncertain text review highlighting, and safe rejection of corrupted/password-protected PDFs).
  - **Paste Questions / Paste Answers** quick parser.
- **AI Answer Engine (3 Modes, Server-Side Only)**:
  - **Mode A — Question → Answer**: Marks-calibrated (`2`, `4`, `6`, `8`, `16` marks) structured exam answers via **Google Gemini**, **OpenAI**, **Anthropic**, or **Ollama** with connection testing (`/api/ai/test`) and strict no-fabrication error reporting when unconfigured.
  - **Mode B — Existing Answer → Micro Notes**: Preserves technical terminology, formulas, and examples while structuring clean numbered headings and subpoints.
  - **Mode C — Multiple Answers → One Best Answer**: Consolidates 2–4+ answers, removes repetition via concept deduplication, merges unique technical details, and outputs one organized study answer.
- **Intelligent A4 Layout Engine (`210 × 297 mm`)**:
  - Configurable `1`, `2`, `3`, or `4` columns with vertical dividers, margins, alignment grid, and snap-to-grid.
  - Initial default font size **`13 pt`** (customizable `7–24 pt`) with `-`/`+` buttons, slider, numeric input, `Reset (13)`, and Devanagari Unicode fallback fonts.
  - Drag-and-reposition blocks directly on the A4 canvas, 50-step Undo/Redo, debounced auto-save, version snapshots, and 8 built-in templates.
- **Vector PDF, Ultra-HD PNG & ZIP Bundles**:
  - Headless Google Chrome (`puppeteer-core`) renders searchable, selectable-text A4 vector PDFs (`595.28 × 841.89 pt`) with embedded fonts.
  - PyMuPDF rasterizes PDF pages directly to lossless PNG at **150 DPI** (`1240 × 1754 px`), **300 DPI** (`2479 × 3508 px`), or **600 DPI** (`4958 × 7016 px`).
  - Downloads individual PNGs, PNG-only ZIP, or a **Complete PDF + PNG ZIP Bundle**.
- **Database Safety & Security**:
  - Persistent SQLite (`better-sqlite3`, WAL mode) with transactional hot backup & validated restore (`/api/database/backup`), plus MySQL schema (`db/migrations/001_init_mysql.sql`).
  - Magic-byte file validation, SVG XSS sanitization, path-traversal protection, security headers, API rate limiting, and optional `APP_ACCESS_TOKEN` middleware.

---

## Technology Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend**: Node.js, Next.js Route Handlers, Zod 4
- **Database**: SQLite (`better-sqlite3`, default) · MySQL (`mysql2` migration ready)
- **PDF, OCR & Export Pipeline**: Python 3 (`PyMuPDF`, `Pillow`), `Tesseract OCR` (`eng`, `hin`), Headless Google Chrome / Chromium (`puppeteer-core`)

---

## Installation & Running Locally

### 1. Prerequisites
- **Node.js `>= 20`**
- **Python `>= 3.10`** with `pymupdf` and `pillow`
- **Tesseract OCR** with `eng` and `hin` language packs
- **Google Chrome** or **Chromium**

### 2. Install & Configure
```bash
git clone https://github.com/bhagyabratagantayat/micromaker.git
cd micromaker

npm install
python3 -m pip install pymupdf pillow

cp .env.example .env
```

Key environment variables in [`.env.example`](.env.example):
- `DB_TYPE` (`sqlite` default) & `SQLITE_PATH` (`./data/micromaker.db`)
- `AI_PROVIDER` (`auto | gemini | openai | anthropic | ollama`)
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OLLAMA_BASE_URL`
- `CHROME_PATH`, `PYTHON_BIN`, `TESSERACT_BIN`
- `APP_ACCESS_TOKEN` (optional bearer/header token for securing public API deployments)
- `MAX_UPLOAD_MB` (`50`)

### 3. Start Locally
```bash
npm run dev
# Or if port 3000 is already in use:
npm run dev -- -p 3001
```
Open `http://localhost:3000` (or `http://localhost:3001`).

---

## AI Provider Configuration

1. Add any provider key in `.env` (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) or run local Ollama (`OLLAMA_BASE_URL`), **or** configure keys securely in the **Settings** tab (persisted server-side only, never exposed to browsers).
2. Click **Test AI Connection** inside **Settings** (calls `POST /api/ai/test`) to verify provider connectivity and latency.

---

## PDF & PNG Export Instructions

1. Open any project in the A4 Studio (`/editor/[projectId]`).
2. Adjust columns (`1–4`), font size (`7–24 pt`), spacing, and templates in the right panel.
3. Open the **Export** tab:
   - Click **Download PDF** or **Preview / Print** for a genuine vector A4 PDF.
   - Select **150**, **300**, or **600 DPI** and click **Render PNG Pages** to download individual `Page_XX.png` files, PNGs ZIP, or the **Complete PDF + PNG ZIP** bundle.

---

## Automated Testing

```bash
npm run lint
npx tsc --noEmit
npm run build
npm run test:core

# Live server API security, DB backup/restore, and responsive screenshot QA:
npx next start -p 3099 &
BASE_URL=http://127.0.0.1:3099 node tests/verify_ui_and_qa.mjs
```

---

## Deployment, Documentation & License

- **Production Deployment Guide (Docker, Volumes, HTTPS, Scaling)**: [DEPLOYMENT.md](DEPLOYMENT.md)
- **Changelog**: [CHANGELOG.md](CHANGELOG.md)
- **Contributing Guide**: [CONTRIBUTING.md](CONTRIBUTING.md)
- **License**: [MIT License](LICENSE)
