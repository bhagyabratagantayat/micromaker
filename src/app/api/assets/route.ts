import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import { recordAsset } from '@/lib/db';
import { sanitizeFileName, sanitizeSvgMarkup, validateUploadedFile } from '@/lib/security';

const ASSETS_DIR = path.join(process.cwd(), 'storage', 'assets');
const ALLOWED_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

export async function POST(req: NextRequest) {
  try {
    if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const projectId = (formData.get('projectId') as string | null) || '';
    if (!file || !projectId) {
      return NextResponse.json({ error: 'file and projectId are required' }, { status: 400 });
    }
    const validation = await validateUploadedFile(file, ALLOWED_IMAGE_EXTS);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const assetId = uuidv4();
    const fileName = `${assetId}${validation.ext}`;
    const filePath = path.join(ASSETS_DIR, fileName);
    const outBuffer =
      validation.ext === '.svg'
        ? Buffer.from(sanitizeSvgMarkup(validation.buffer.toString('utf8')), 'utf8')
        : validation.buffer;
    fs.writeFileSync(filePath, outBuffer);

    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
    };

    const safeOriginal = sanitizeFileName(file.name);
    recordAsset({
      id: assetId,
      projectId,
      filename: safeOriginal,
      mimeType: mimeMap[validation.ext] || 'image/png',
      filePath,
    });

    return NextResponse.json({
      assetId,
      url: `/api/assets/${assetId}`,
      filename: safeOriginal,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Asset upload failed' },
      { status: 500 }
    );
  }
}
