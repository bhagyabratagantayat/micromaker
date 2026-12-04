import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { getAssetById } from '@/lib/db';
import { isPathInsideStorage } from '@/lib/security';

export async function GET(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const asset = getAssetById(id);
  if (!asset || !isPathInsideStorage(asset.file_path) || !fs.existsSync(asset.file_path)) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }
  const buf = fs.readFileSync(asset.file_path);
  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': asset.mime_type,
      'Content-Length': String(buf.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
