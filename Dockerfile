FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install Chromium, Python 3, Tesseract (English + Hindi), Devanagari/Serif fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    python3 \
    python3-pip \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    fonts-liberation \
    fonts-noto-core \
    fonts-noto-devanagari \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir --break-system-packages pymupdf pillow

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

RUN npm run build

RUN mkdir -p /app/data /app/storage/exports /app/storage/assets /app/storage/tmp

ENV NODE_ENV=production \
    PORT=3000 \
    CHROME_PATH=/usr/bin/chromium \
    PYTHON_BIN=python3 \
    TESSERACT_BIN=tesseract \
    SQLITE_PATH=/app/data/micromaker.db

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD curl -f http://localhost:3000/api/health || exit 1

CMD ["sh", "-c", "npx next start -H 0.0.0.0 -p ${PORT:-3000}"]
