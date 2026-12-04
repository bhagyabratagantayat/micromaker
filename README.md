# Micro Notes Maker & A4 PDF Studio

An AI-powered web studio that converts examination questions, existing answers, question banks, and scanned study PDFs into compact, print-ready A4 Micro Notes with live column layout control, genuine vector PDF export, and Ultra-HD (150 / 300 / 600 DPI) PNG rendering.

---

## Key Features

- **Multi-Modal Input System**:
  - Manual structured Q&A editor with drag-and-drop reordering, duplicate, delete, and diagram attachments (image upload + inline vector SVG block diagrams).
  - **Vector PDF Import** (extracts questions, numbering, marks sections, and subjects).
  - **Scanned PDF & Batch Image OCR** (column-aware ink-projection column slicer + Tesseract 5 OCR with per-entry confidence badges and uncertain text review highlighting).
  - **Paste Questions / Paste Answers** quick parser.
- **AI Answer Engine (3 Modes, Provider-Independent Server-Side)**:
  - **Mode A — Question → Answer**: Marks-calibrated (`2`, `4`, `6`, `8`, `16` marks) structured exam answers via Google Gemini, OpenAI, Anthropic, or Ollama (clearly reports unconfigured keys rather than fabricating answers).
  - **Mode B — Existing Answer → Micro Notes**: Preserves technical terminology, formulas, definitions, and examples while structuring clean numbered headings and subpoints.
  - **Mode C — Multiple Answers → One Best Answer**: Reads 2–4+ answers, removes repetition via concept deduplication, merges unique technical details, and outputs one organized study answer.
- **Intelligent A4 Layout Engine (`210 × 297 mm`)**:
  - Configurable `1`, `2`, `3`, or `4` columns with column dividers, customizable margins, alignment grid, and snap-to-grid.
  - Initial default font size **`13 pt`** (customizable `7–24 pt`) with `-`/`+` buttons, slider, numeric input, and `Reset (13)`.
  - Never clips or shrinks text below the user-selected size — automatically wraps and paginates with `Q N (contd.)` headers across as many A4 pages as needed.
  - Drag-and-reposition selected blocks directly on the A4 canvas or nudge via Position controls.
  - 50-step Undo/Redo, debounced auto-save, version snapshots, and 8 built-in print-optimized templates (+ custom saved templates).
- **Genuine Vector PDF & Ultra-HD PNG Export**:
  - Headless Google Chrome (`puppeteer-core`) renders true selectable-text A4 vector PDFs (`595.28 × 841.89 pt`) with embedded fonts and Unicode/math symbols.
  - PyMuPDF rasterizes every PDF page directly to lossless PNG at **150 DPI** (`1240 × 1754 px`), **300 DPI** (`2479 × 3508 px`), or **600 DPI** (`4958 × 7016 px`).
  - Downloads individual pages, PNGs ZIP, or a **Complete PDF + PNG ZIP Bundle**.
- **Persistent Database & Security**:
  - Zero-config embedded SQLite (`data/micromaker.db`) by default, with full MySQL migration DDL in `db/migrations/001_init_mysql.sql`.
  - Server-side-only AI API keys, MIME/size upload checks, filename sanitization, parameterized SQL queries, rate limiting, and automatic temp file cleanup.

---

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend / API**: Next.js Route Handlers, Zod validation, Node.js
- **Database**: SQLite (`better-sqlite3`, default) · MySQL (`mysql2` schema included)
- **PDF & OCR Pipeline**: Python 3 (`PyMuPDF`, `Pillow`), `Tesseract OCR`, Headless Google Chrome (`puppeteer-core`)

---

## macOS Setup Instructions

### 1. System Prerequisites
Install or verify the required tools on macOS:
- **Node.js `>= 20`** (`node -v`)
- **Python `>= 3.10`** (`python3 --version`)
- **Tesseract OCR** (`brew install tesseract` or Conda `tesseract`)
- **Google Chrome** installed at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (or set `CHROME_PATH`)

### 2. Install Dependencies
```bash
git clone https://github.com/bhagyabratagantayat/micromaker.git
cd micromaker

# Node.js dependencies
npm install

# Python PDF & image dependencies
python3 -m pip install pymupdf pillow
```

### 3. Environment Configuration
Copy `.env.example` to `.env` and fill in any optional AI keys or custom binary paths:
```bash
cp .env.example .env
```

Key environment variables (`.env.example`):
| Variable | Default / Example | Description |
| :--- | :--- | :--- |
| `DB_TYPE` | `sqlite` | Database backend (`sqlite` or `mysql`) |
| `SQLITE_PATH` | `./data/micromaker.db` | Local SQLite database path |
| `AI_PROVIDER` | `auto` | `auto \| gemini \| openai \| anthropic \| ollama` |
| `GEMINI_API_KEY` | *(empty)* | Server-side Google Gemini API key |
| `OPENAI_API_KEY` | *(empty)* | Server-side OpenAI / compatible API key |
| `ANTHROPIC_API_KEY` | *(empty)* | Server-side Anthropic Claude API key |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Local Ollama endpoint |
| `CHROME_PATH` | `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` | Chrome binary for vector PDF rendering |
| `PYTHON_BIN` | `/opt/anaconda3/bin/python3` | Python interpreter with `pymupdf` & `PIL` |
| `TESSERACT_BIN` | `/opt/anaconda3/bin/tesseract` | Tesseract OCR executable |
| `MAX_UPLOAD_MB` | `50` | Maximum PDF/image upload size in MB |

> **Security Note**: Never commit `.env` or API keys. API keys configured via `.env` or the UI **Settings** panel are stored exclusively on the server and never sent to browser clients.

---

## Running, Testing & Deployment

### Development Server
```bash
npm run dev
# Or specify another port if 3000 is busy:
npm run dev -- -p 3001
```

### Production Build & Start
```bash
npm run lint
npx tsc --noEmit
npm run build
npm run start
```

### Automated Test Suite
```bash
# Core end-to-end suite (PDF extraction, 12-page 4-col OCR, AI Modes A/B/C, A4 layout 1-48 Qs & 7-24pt, PDF/PNG/ZIP export, DB persistence)
npm run test:core

# Live HTTP API security & responsive UI screenshot verification (start server on port 3099 first)
npx next start -p 3099 &
BASE_URL=http://127.0.0.1:3099 node tests/verify_ui_and_qa.mjs
```

### Optional MySQL Deployment
1. Initialize schema from `db/migrations/001_init_mysql.sql`:
   ```bash
   mysql -u root -p < db/migrations/001_init_mysql.sql
   ```
2. Set `DB_TYPE=mysql` and `MYSQL_*` credentials in `.env`.
