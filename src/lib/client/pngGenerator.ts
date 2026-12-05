'use client';

import JSZip from 'jszip';
import { generateClientVectorPdf } from '@/lib/client/pdfGenerator';
import { Project } from '@/types/micro-notes';

export interface RenderedPngPage {
  pageNumber: number;
  fileName: string;
  widthPx: number;
  heightPx: number;
  fileSize: number;
  blob: Blob;
  previewUrl: string;
}

export interface ClientPngExportResult {
  dpi: 150 | 300 | 600;
  pageCount: number;
  pdfFileName: string;
  pdfBlob: Blob;
  pages: RenderedPngPage[];
  pngZipBlob: Blob;
  pngZipFileName: string;
  bundleZipBlob: Blob;
  bundleZipFileName: string;
}

/**
 * Renders every page of the vector A4 PDF page-by-page to exact 150 / 300 / 600 DPI PNGs
 * and packages downloadable PNG + PDF ZIP bundles entirely inside the browser.
 */
export async function generateClientPngsAndZip(
  project: Project,
  dpi: 150 | 300 | 600 = 300,
  onProgress?: (msg: string) => void
): Promise<ClientPngExportResult> {
  onProgress?.('Building vector A4 PDF...');
  const pdfResult = await generateClientVectorPdf(project);

  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

  const loadingTask = pdfjs.getDocument({ data: pdfResult.pdfBytes.slice() });
  const pdfDoc = await loadingTask.promise;

  const scale = dpi / 72;
  const pages: RenderedPngPage[] = [];
  const pngZip = new JSZip();
  const bundleZip = new JSZip();
  bundleZip.file(pdfResult.fileName, pdfResult.pdfBytes);

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      onProgress?.(`Rendering Page ${pageNum} of ${pdfDoc.numPages} at ${dpi} DPI...`);
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const w = Math.round(viewport.width);
      const h = Math.round(viewport.height);

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(
          `Browser canvas memory allocation failed at ${dpi} DPI (${w}×${h}px). Try 300 DPI or 150 DPI.`
        );
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      await page.render({
        canvasContext: ctx,
        canvas,
        viewport,
      }).promise;

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      // Immediately release canvas GPU/RAM before moving to next page
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      if (!blob || blob.size === 0) {
        throw new Error(
          `Failed to encode Page ${pageNum} PNG at ${dpi} DPI (${w}×${h}px). Try 300 DPI if browser memory is constrained.`
        );
      }

      const padded = String(pageNum).padStart(2, '0');
      const fileName = `Page_${padded}.png`;
      const buf = new Uint8Array(await blob.arrayBuffer());
      pngZip.file(fileName, buf);
      bundleZip.file(fileName, buf);

      pages.push({
        pageNumber: pageNum,
        fileName,
        widthPx: w,
        heightPx: h,
        fileSize: blob.size,
        blob,
        previewUrl: URL.createObjectURL(blob),
      });
    }
  } finally {
    await loadingTask.destroy().catch(() => {});
  }

  onProgress?.('Creating ZIP archives...');
  const slug = pdfResult.fileName.replace(/\.pdf$/i, '');
  const pngZipBlob = await pngZip.generateAsync({ type: 'blob' });
  const bundleZipBlob = await bundleZip.generateAsync({ type: 'blob' });

  return {
    dpi,
    pageCount: pages.length,
    pdfFileName: pdfResult.fileName,
    pdfBlob: pdfResult.blob,
    pages,
    pngZipBlob,
    pngZipFileName: `${slug}_${dpi}dpi_PNGs.zip`,
    bundleZipBlob,
    bundleZipFileName: `${slug}_${dpi}dpi_Complete_Bundle.zip`,
  };
}
