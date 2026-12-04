import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { getExportById } from '@/lib/db';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const rec = getExportById(id);
  if (!rec || !fs.existsSync(rec.filePath)) {
    return NextResponse.json({ error: 'Exported file not found' }, { status: 404 });
  }

  const inline = req.nextUrl.searchParams.get('inline') === '1';
  const buf = fs.readFileSync(rec.filePath);
  const contentType =
    rec.format === 'pdf' ? 'application/pdf' : rec.format === 'png' ? 'image/png' : 'application/zip';

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buf.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${rec.fileName}"`,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
