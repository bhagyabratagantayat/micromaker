import { NextRequest, NextResponse } from 'next/server';
import { createProject, getProject, updateProject } from '@/lib/db';
import { parseExtractedDocument, parsedItemsToEntries } from '@/lib/import/parser';
import { runPdfExtract } from '@/lib/import/runner';
import { checkRateLimit, cleanupOldTempFiles, safeUnlink, validateUploadedFile, writeTempBuffer } from '@/lib/security';

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`import-pdf:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded. Please wait a moment.' }, { status: 429 });
  }
  cleanupOldTempFiles();

  let tempPath = '';
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    const projectId = (formData.get('projectId') as string | null) || '';
    const title = (formData.get('title') as string | null) || '';
    const templateId = (formData.get('templateId') as string | null) || 'compact-4col';
    const ocrLang = (formData.get('ocrLang') as string | null) || 'eng+hin';

    if (!file) {
      return NextResponse.json({ error: 'Please select a PDF file to upload.' }, { status: 400 });
    }
    const validation = await validateUploadedFile(file, ['.pdf']);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    tempPath = writeTempBuffer(validation.buffer, file.name, 'pdf');
    const extract = await runPdfExtract(tempPath, ocrLang);
    const parsed = parseExtractedDocument(extract);

    if (projectId) {
      const existing = getProject(projectId);
      if (!existing) return NextResponse.json({ error: 'Target project not found' }, { status: 404 });
      const newEntries = parsedItemsToEntries(projectId, parsed.items, (existing.entries ?? []).length);
      const updated = updateProject(projectId, {
        entries: [...(existing.entries ?? []), ...newEntries],
      });
      return NextResponse.json({
        project: updated,
        extractedCount: parsed.items.length,
        pageCount: extract.pageCount,
        ocrPages: extract.ocrPages,
        warnings: parsed.warnings,
      });
    }

    const baseTitle = title.trim() || file.name.replace(/\.pdf$/i, '') || 'Imported PDF Notes';
    const created = createProject({
      title: baseTitle,
      subject: parsed.subject,
      templateId,
    });
    const entries = parsedItemsToEntries(created.id, parsed.items, 0);
    const updated = updateProject(created.id, { entries });

    return NextResponse.json({
      project: updated,
      extractedCount: parsed.items.length,
      pageCount: extract.pageCount,
      ocrPages: extract.ocrPages,
      warnings: parsed.warnings,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'PDF import failed';
    const isClientInputErr = /password-protected|corrupted|unreadable|empty/i.test(msg);
    return NextResponse.json({ error: msg }, { status: isClientInputErr ? 400 : 500 });
  } finally {
    safeUnlink(tempPath);
  }
}
