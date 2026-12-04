# Changelog

All notable changes to **Micro Notes Maker & A4 PDF Studio** are documented in this file.

## [1.0.0] - 2026-12-05

### Added
- **Dashboard & Project Management**: Full blue-and-white studio dashboard (`Create New Micro Notes`, `Import PDF`, `Import Images`, `Paste Questions`, `Paste Answers`, `Generate Answers with AI`, `Combine Multiple Answers`, `My Projects`, `Exported PDFs`, `Exported PNGs`, `Templates`, `Settings`).
- **Vector PDF & Bilingual OCR Import**: PyMuPDF text extraction for vector PDFs, mixed text+image page detection, column-aware ink-projection slicing + Tesseract 5 (`eng+hin`) OCR, confidence badges, review highlighting, and clean error messages for password-protected or corrupted PDFs.
- **AI Engine (3 Modes)**: Provider-independent server-side integration supporting Google Gemini, OpenAI, Anthropic, and Ollama with connection tester (`/api/ai/test`), retry/error handling, Mode A (marks-calibrated answer generation), Mode B (deterministic + LLM answer structuring preserving formulas), and Mode C (multi-answer deduplication & synthesis).
- **A4 Studio & Layout Engine**: Live `210 × 297 mm` preview, `1–4` column layout, `7–24 pt` font customization (default `13 pt`), Hindi Devanagari Unicode font support, SVG & image diagrams, drag-and-drop Q&A reordering, pointer drag block repositioning, 50-step Undo/Redo, debounced auto-save, version snapshots, and 8 built-in templates.
- **Vector PDF, Ultra-HD PNG & ZIP Bundles**: Headless Chrome vector PDF generation (`595 × 842 pt`, embedded fonts, searchable text), PyMuPDF PNG rasterization at `150 / 300 / 600 DPI`, PNG-only ZIP, and Complete PDF+PNG ZIP bundles.
- **Database Safety & Security**: Transactional SQLite hot backup and validated restore (`/api/database/backup`), magic-byte upload verification, SVG XSS sanitization, path-traversal guards, HTTP security headers, API rate limiting, and optional `APP_ACCESS_TOKEN` protection.
- **Deployment & Documentation**: `Dockerfile`, `docker-compose.yml`, `DEPLOYMENT.md`, `CONTRIBUTING.md`, `LICENSE`, and comprehensive `README.md`.
