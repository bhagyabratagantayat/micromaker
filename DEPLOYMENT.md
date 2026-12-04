# Production Deployment Guide

## 1. Architecture Requirements (Important!)

Micro Notes Maker & A4 PDF Studio runs **Node.js + Next.js**, **Python 3 (`PyMuPDF`, `Pillow`)**, **Tesseract OCR (`eng`, `hin`)**, and **Headless Chromium / Google Chrome** for genuine vector PDF generation.

> **Important Ephemeral Serverless Warning:**
> Do **NOT** deploy this application as-is to serverless platforms with ephemeral filesystems or strict function size/timeout limits (such as Vercel Hobby/Standard Serverless Functions). Serverless functions lack persistent disk for SQLite (`data/micromaker.db`), cannot run native Chromium + Python + Tesseract easily within cold-start/size limits, and discard local filesystem writes between invocations.

### Recommended Hosting Platforms
Deploy using the provided **Docker container** on a persistent container/VM host with attached persistent storage:
- **Railway** (Docker + attached volume mounted at `/app/data` and `/app/storage`)
- **Render** (Docker Web Service + Persistent Disk mounted at `/app/data` and `/app/storage`)
- **Fly.io** (Docker + Fly Volume mounted at `/app/data` and `/app/storage`)
- **Self-Hosted VPS / Cloud VM** (Ubuntu/Debian/macOS + Docker Compose + Nginx/Caddy HTTPS reverse proxy)

---

## 2. Docker & Persistent Storage Setup

The included `Dockerfile` and `docker-compose.yml` bundle Node.js 22, Python 3 + `pymupdf` + `pillow`, `tesseract-ocr` (`eng` + `hin`), and `chromium` in one reproducible image.

```bash
# 1. Configure environment variables
cp .env.example .env
# Edit .env and set AI keys + APP_ACCESS_TOKEN (recommended for public deployments)

# 2. Build and run with persistent volumes
docker compose up -d --build

# 3. Verify health check
curl -f http://localhost:3000/api/health
```

Persistent volumes in `docker-compose.yml`:
- `./data:/app/data` — SQLite WAL database (`micromaker.db`) & automatic pre-restore backups
- `./storage:/app/storage` — Exported PDFs, PNGs, ZIP bundles, and uploaded diagram assets

---

## 3. Production Environment Variables

| Variable | Required | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | `production` |
| `DB_TYPE` | Yes | `sqlite` (persistent disk) or `mysql` (`db/migrations/001_init_mysql.sql`) |
| `SQLITE_PATH` | Yes | `/app/data/micromaker.db` (Docker) or `./data/micromaker.db` |
| `APP_ACCESS_TOKEN` | Recommended | Set a strong random token if exposing APIs publicly |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` | Optional | Server-side AI credentials for Mode A generation |
| `CHROME_PATH` | Yes | `/usr/bin/chromium` (Linux/Docker) or `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (macOS) |
| `PYTHON_BIN` | Yes | `python3` (Docker) or `/opt/anaconda3/bin/python3` (macOS) |
| `TESSERACT_BIN` | Yes | `tesseract` |
| `MAX_UPLOAD_MB` | Optional | Default `50` |

---

## 4. HTTPS & Reverse Proxy Requirements

Always terminate TLS (HTTPS) in front of the Node.js process (`Caddy`, `Nginx + Certbot`, or platform-managed TLS on Railway/Render/Fly.io):
- Enables `Web Share API` and clipboard copy in browser editors.
- Protects uploaded PDFs, notes, and any optional `APP_ACCESS_TOKEN` or Settings key updates in transit.

Example Nginx snippet:
```nginx
server {
    listen 443 ssl http2;
    server_name notes.example.com;
    client_max_body_size 55M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }
}
```

---

## 5. Health Check, Backups & Migration Strategy

- **Health Check Endpoint**: `GET /api/health` verifies SQLite `PRAGMA integrity_check`, table counts, and presence of Chromium & Tesseract binaries.
- **Database Backup**: Schedule `GET /api/database/backup` or copy `/app/data/micromaker.db` cleanly via `sqlite3 .backup` / UI **Settings → Download DB Backup**.
- **Scaling Beyond Single-Instance SQLite**: If running multiple horizontal containers concurrently, migrate persistent storage to MySQL (`db/migrations/001_init_mysql.sql`) or PostgreSQL + S3 object storage for `storage/`.
