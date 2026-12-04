# Contributing to Micro Notes Maker & A4 PDF Studio

Thank you for contributing to Micro Notes Maker & A4 PDF Studio.

## Development Workflow
1. Fork the repository and create a feature branch from `main`.
2. Install Node.js (`>=20`) and Python (`>=3.10`, `pymupdf`, `pillow`) plus `tesseract` and Chrome/Chromium.
3. Copy `.env.example` to `.env` and never commit `.env`, API keys, `.db` files, or private uploads.
4. Keep changes minimal, modular, and strictly typed (`npx tsc --noEmit`).

## Verification Before Opening a Pull Request
Run all automated checks locally before pushing:
```bash
npm run lint
npx tsc --noEmit
npm run build
npm run test:core
```

For UI, layout, or export changes, also run the headless browser QA check (`tests/verify_ui_and_qa.mjs`) and inspect rendered PDF/PNG outputs at high zoom for typography clipping or overlap.

## Coding Standards
- Maintain strict TypeScript (`strict: true`).
- Validate all API payloads with Zod and all uploaded binaries with magic-byte checks in `src/lib/security.ts`.
- Never return server-side AI keys or local filesystem secrets from API endpoints.
- Use parameterized SQL queries exclusively.
