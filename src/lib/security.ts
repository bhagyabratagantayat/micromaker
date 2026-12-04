import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';

const MAX_UPLOAD_BYTES = (Number(process.env.MAX_UPLOAD_MB || 50) || 50) * 1024 * 1024;
const TMP_DIR = path.join(process.cwd(), 'storage', 'tmp');
const STORAGE_DIR = path.resolve(process.cwd(), 'storage');

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

/**
 * Verifies optional API access token when APP_ACCESS_TOKEN is configured for public deployments.
 */
export function checkApiAuth(req: NextRequest): { ok: true } | { ok: false; error: string } {
  const configuredToken = process.env.APP_ACCESS_TOKEN?.trim();
  if (!configuredToken) return { ok: true };
  const authHeader = req.headers.get('authorization') || '';
  const tokenHeader = req.headers.get('x-app-token') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (bearer === configuredToken || tokenHeader === configuredToken) {
    return { ok: true };
  }
  return { ok: false, error: 'Unauthorized: invalid or missing API access token.' };
}

/**
 * Sanitizes filenames to prevent directory traversal or control characters.
 */
export function sanitizeFileName(name: string): string {
  const base = path.basename(name || 'file');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'file';
}

/**
 * Ensures resolved file paths stay strictly inside storage/ (prevents path traversal).
 */
export function isPathInsideStorage(targetPath: string): boolean {
  const resolved = path.resolve(targetPath);
  return resolved === STORAGE_DIR || resolved.startsWith(STORAGE_DIR + path.sep);
}

/**
 * Strips dangerous script, event handler, and external script vectors from SVG markup.
 */
export function sanitizeSvgMarkup(svg: string): string {
  if (!svg) return '';
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .trim();
}

/**
 * Validates file extension, size, AND binary magic bytes so spoofed executables/files are rejected.
 */
export async function validateUploadedFile(
  file: File,
  allowedExtensions: string[]
): Promise<{ ok: true; ext: string; buffer: Buffer } | { ok: false; error: string }> {
  if (!file || typeof file.arrayBuffer !== 'function') {
    return { ok: false, error: 'No valid file provided.' };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Uploaded file is empty.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File exceeds maximum allowed size of ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB.`,
    };
  }
  const ext = path.extname(file.name || '').toLowerCase();
  if (!allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file format "${ext || 'unknown'}". Allowed: ${allowedExtensions.join(', ')}`,
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const headHex = buffer.subarray(0, 16).toString('hex');
  const headAscii = buffer.subarray(0, 512).toString('utf8').trimStart();

  if (ext === '.pdf') {
    if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
      return { ok: false, error: 'Invalid PDF file signature (corrupted or spoofed file).' };
    }
  } else if (ext === '.png') {
    if (!headHex.startsWith('89504e470d0a1a0a')) {
      return { ok: false, error: 'Invalid PNG file signature.' };
    }
  } else if (ext === '.jpg' || ext === '.jpeg') {
    if (!headHex.startsWith('ffd8ff')) {
      return { ok: false, error: 'Invalid JPEG file signature.' };
    }
  } else if (ext === '.webp') {
    if (!(buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP')) {
      return { ok: false, error: 'Invalid WebP file signature.' };
    }
  } else if (ext === '.bmp') {
    if (buffer.subarray(0, 2).toString('ascii') !== 'BM') {
      return { ok: false, error: 'Invalid BMP file signature.' };
    }
  } else if (ext === '.tif' || ext === '.tiff') {
    if (!(headHex.startsWith('49492a00') || headHex.startsWith('4d4d002a'))) {
      return { ok: false, error: 'Invalid TIFF file signature.' };
    }
  } else if (ext === '.svg') {
    if (!headAscii.toLowerCase().includes('<svg')) {
      return { ok: false, error: 'Invalid SVG XML content.' };
    }
  } else if (ext === '.db' || ext === '.sqlite') {
    if (!buffer.subarray(0, 16).toString('ascii').startsWith('SQLite format 3')) {
      return { ok: false, error: 'Invalid SQLite database file header.' };
    }
  }

  return { ok: true, ext, buffer };
}

export function writeTempBuffer(buffer: Buffer, originalName: string, prefix = 'upload'): string {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
  const safeExt = path.extname(sanitizeFileName(originalName)) || '.bin';
  const target = path.join(TMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  fs.writeFileSync(target, buffer);
  return target;
}

export function safeUnlink(filePath: string) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore cleanup errors
  }
}

export function cleanupOldTempFiles(maxAgeMs = 3600_000) {
  try {
    if (!fs.existsSync(TMP_DIR)) return;
    const now = Date.now();
    for (const f of fs.readdirSync(TMP_DIR)) {
      const p = path.join(TMP_DIR, f);
      const st = fs.statSync(p);
      if (now - st.mtimeMs > maxAgeMs) fs.unlinkSync(p);
    }
  } catch {
    // ignore
  }
}
