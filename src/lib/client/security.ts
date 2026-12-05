const MAX_UPLOAD_MB = 50;
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export function sanitizeSvgMarkup(svg: string): string {
  if (!svg) return '';
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .trim();
}

export async function validateClientUploadedFile(
  file: File,
  allowedExtensions: string[]
): Promise<{ ok: true; ext: string; buffer: ArrayBuffer } | { ok: false; error: string }> {
  if (!file) return { ok: false, error: 'Please select a valid file.' };
  if (file.size <= 0) return { ok: false, error: 'Uploaded file is empty.' };
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File exceeds the ${MAX_UPLOAD_MB} MB browser processing limit.`,
    };
  }

  const name = file.name || '';
  const dotIdx = name.lastIndexOf('.');
  const ext = dotIdx >= 0 ? name.slice(dotIdx).toLowerCase() : '';
  if (!allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `Unsupported file format "${ext || 'unknown'}". Allowed: ${allowedExtensions.join(', ')}`,
    };
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer.slice(0, 1024));
  const hex = Array.from(bytes.slice(0, 16))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const headAscii = new TextDecoder('utf-8', { fatal: false }).decode(bytes);

  if (ext === '.pdf') {
    if (!headAscii.includes('%PDF-')) {
      return { ok: false, error: 'Invalid PDF signature (corrupted or spoofed file).' };
    }
  } else if (ext === '.png') {
    if (!hex.startsWith('89504e470d0a1a0a')) {
      return { ok: false, error: 'Invalid PNG file signature.' };
    }
  } else if (ext === '.jpg' || ext === '.jpeg') {
    if (!hex.startsWith('ffd8ff')) {
      return { ok: false, error: 'Invalid JPEG file signature.' };
    }
  } else if (ext === '.webp') {
    if (!(headAscii.slice(0, 4) === 'RIFF' && headAscii.slice(8, 12) === 'WEBP')) {
      return { ok: false, error: 'Invalid WebP file signature.' };
    }
  } else if (ext === '.bmp') {
    if (!headAscii.startsWith('BM')) {
      return { ok: false, error: 'Invalid BMP file signature.' };
    }
  } else if (ext === '.tif' || ext === '.tiff') {
    if (!(hex.startsWith('49492a00') || hex.startsWith('4d4d002a'))) {
      return { ok: false, error: 'Invalid TIFF file signature.' };
    }
  } else if (ext === '.svg') {
    if (!headAscii.toLowerCase().includes('<svg')) {
      return { ok: false, error: 'Invalid SVG XML content.' };
    }
  }

  return { ok: true, ext, buffer };
}

export async function fileToCompressedDataUrl(file: File, maxDimension = 1200): Promise<string> {
  if (file.name.toLowerCase().endsWith('.svg')) {
    const raw = await file.text();
    const clean = sanitizeSvgMarkup(raw);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  }
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Failed to decode image'));
      i.src = blobUrl;
    });
    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round((img.width || 600) * scale));
    const h = Math.max(1, Math.round((img.height || 400) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', 0.85);
    canvas.width = 0;
    canvas.height = 0;
    return out;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
