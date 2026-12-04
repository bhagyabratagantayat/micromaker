import { NextRequest, NextResponse } from 'next/server';
import { createProject, getProject, updateProject } from '@/lib/db';
import { parseExtractedDocument, parsedItemsToEntries, PdfExtractResult } from '@/lib/import/parser';
import { runImageOcr } from '@/lib/import/runner';
import { checkRateLimit, safeUnlink, validateUploadedFile, writeTempBuffer } from '@/lib/security';

const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tif', '.tiff'];

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`import-img:${ip}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded.' }, { status: 429 });
  }

  const tempFiles: string[] = [];
  try {
    const formData = await req.formData();
    const files = formData.getAll('files') as File[];
    const projectId = (formData.get('projectId') as string | null) || '';
    const title = (formData.get('title') as string | null) || 'OCR Image Notes';
    const templateId = (formData.get('templateId') as string | null) || 'compact-4col';
    const ocrLang = (formData.get('ocrLang') as string | null) || 'eng+hin';

    if (!files || files.length === 0) {
      return NextResponse.json({ error: 'Upload at least one image file.' }, { status: 400 });
    }
    if (files.length > 25) {
      return NextResponse.json({ error: 'Maximum 25 images per batch upload.' }, { status: 400 });
    }

    const pages: PdfExtractResult['pages'] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const check = await validateUploadedFile(f, IMAGE_EXTS);
      if (!check.ok) {
        return NextResponse.json({ error: `${f.name}: ${check.error}` }, { status: 400 });
      }
      const tp = writeTempBuffer(check.buffer, f.name, `img_${i}`);
      tempFiles.push(tp);
      const ocr = await runImageOcr(tp, ocrLang);
      pages.push({
        pageNumber: i + 1,
        mode: 'ocr',
        text: ocr.text,
        columns: ocr.columns,
        confidence: ocr.confidence,
        columnsDetected: ocr.columnsDetected,
      });
    }

    const parsed = parseExtractedDocument({
      fileName: files[0].name,
      pageCount: pages.length,
      ocrPages: pages.length,
      pages,
    });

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
        warnings: parsed.warnings,
      });
    }

    const created = createProject({ title, templateId });
    const entries = parsedItemsToEntries(created.id, parsed.items, 0);
    const updated = updateProject(created.id, { entries });
    return NextResponse.json({
      project: updated,
      extractedCount: parsed.items.length,
      warnings: parsed.warnings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Image OCR import failed' },
      { status: 500 }
    );
  } finally {
    tempFiles.forEach(safeUnlink);
  }
}
