import fs from 'node:fs';
import path from 'node:path';

const MAX_UPLOAD_BYTES = (Number(process.env.MAX_UPLOAD_MB || 50) || 50) * 1024 * 1024;
const TMP_DIR = path.join(process.cwd(), 'storage', 'tmp');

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

export function validateUploadedFile(
  file: File,
  allowedExtensions: string[]
): { ok: true; ext: string } | { ok: false; error: string } {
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
  return { ok: true, ext };
}

export async function writeTempFile(file: File, prefix = 'upload'): Promise<string> {
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
  const safeExt = path.extname(file.name || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
  const target = path.join(TMP_DIR, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  const buf = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(target, buf);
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
