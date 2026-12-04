import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { createDatabaseBackupFile, restoreDatabaseFromFile } from '@/lib/db';
import { checkRateLimit, safeUnlink, validateUploadedFile, writeTempBuffer } from '@/lib/security';

export async function GET(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`db-backup:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }
  let backupPath = '';
  try {
    const backup = await createDatabaseBackupFile();
    backupPath = backup.filePath;
    const buf = fs.readFileSync(backup.filePath);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-sqlite3',
        'Content-Length': String(buf.length),
        'Content-Disposition': `attachment; filename="${backup.fileName}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Database backup failed' },
      { status: 500 }
    );
  } finally {
    safeUnlink(backupPath);
  }
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`db-restore:${ip}`, 5, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }
  let tempPath = '';
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Please upload a .db or .sqlite backup file.' }, { status: 400 });
    }
    const validation = await validateUploadedFile(file, ['.db', '.sqlite']);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    tempPath = writeTempBuffer(validation.buffer, file.name, 'restore');
    const res = await restoreDatabaseFromFile(tempPath);
    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Database restore failed' },
      { status: 400 }
    );
  } finally {
    safeUnlink(tempPath);
  }
}
