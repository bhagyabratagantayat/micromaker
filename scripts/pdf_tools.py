#!/usr/bin/env python3
"""
PDF & Image Processing Utility for Micro Notes Maker & A4 PDF Studio.
Handles:
  1. Vector PDF text extraction + column-aware Tesseract OCR for scanned PDFs
  2. Multi-image OCR with confidence reporting
  3. High-DPI (150 / 300 / 600 DPI) PNG rasterization directly from vector PDFs
  4. PDF structural & font-embedding inspection
"""

import io
import json
import os
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Tuple

import pymupdf
from PIL import Image, ImageOps


TESSERACT_BIN = os.environ.get("TESSERACT_BIN", "tesseract")


def run_tesseract_tsv(img: Image.Image, psm: int = 6, lang: str = "eng+hin") -> Tuple[str, float]:
    """Run Tesseract OCR once returning both plain text (.txt) and TSV confidence data (.tsv)."""
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = os.path.join(tmp_dir, "input.png")
        out_base = os.path.join(tmp_dir, "output")

        # Convert to crisp grayscale and upscale narrow columns so Tesseract preserves word spacing
        gray = ImageOps.grayscale(img)
        if gray.width < 1100:
            scale = 1.45 if gray.width >= 600 else 2.0
            gray = gray.resize(
                (int(gray.width * scale), int(gray.height * scale)),
                Image.Resampling.LANCZOS,
            )
        gray.save(tmp_path, format="PNG")

        sub_env = os.environ.copy()
        sub_env.setdefault("OMP_THREAD_LIMIT", "2")
        subprocess.run(
            [TESSERACT_BIN, tmp_path, out_base, "--psm", str(psm), "-l", lang, "txt", "tsv"],
            capture_output=True,
            text=True,
            env=sub_env,
            timeout=120,
        )

        txt_file = f"{out_base}.txt"
        tsv_file = f"{out_base}.tsv"
        text = ""
        if os.path.exists(txt_file):
            with open(txt_file, "r", encoding="utf-8", errors="replace") as fh:
                text = fh.read().strip()

        confs: List[float] = []
        if os.path.exists(tsv_file):
            with open(tsv_file, "r", encoding="utf-8", errors="replace") as fh:
                for line in fh.read().splitlines()[1:]:
                    parts = line.split("\t")
                    if len(parts) >= 12:
                        try:
                            c = float(parts[10])
                            w = parts[11].strip()
                            if c >= 0 and w:
                                confs.append(c)
                        except ValueError:
                            pass

        mean_conf = round(sum(confs) / len(confs), 1) if confs else 0.0
        return text, mean_conf


def detect_column_slices(img: Image.Image) -> List[Tuple[int, int]]:
    """
    Detect 2, 3, or 4 column boundaries using vertical ink-projection valleys.
    Returns list of (x_start, x_end) slices. Falls back to [(0, width)] if single-column.
    """
    gray = ImageOps.grayscale(img)
    w, h = gray.size
    if w < 600:
        return [(0, w)]

    # Sample middle 80% vertically to ignore header/footer rules
    y0, y1 = int(h * 0.05), int(h * 0.95)
    cropped = gray.crop((0, y0, w, y1))
    # Downscale vertically for fast projection
    small = cropped.resize((w, 200), Image.Resampling.BILINEAR)
    pixels = small.load()

    # Compute dark-pixel ratio per x coordinate (ignoring thin 1-3px divider lines)
    col_ink = []
    for x in range(w):
        dark = 0
        for y in range(200):
            if pixels[x, y] < 200:
                dark += 1
        col_ink.append(dark / 200.0)

    # Check candidate column counts: 4, 3, 2
    for ncols in (4, 3, 2):
        # Expected divider centers around i * w / ncols
        slices: List[Tuple[int, int]] = []
        split_points: List[int] = [0]
        valid = True
        for i in range(1, ncols):
            center = int(w * i / ncols)
            search_lo = max(10, center - int(w * 0.04))
            search_hi = min(w - 10, center + int(w * 0.04))
            # Find minimum-ink gutter window (width 7px) ignoring single-px border line
            best_x = center
            best_score = 999.0
            for x in range(search_lo, search_hi):
                # Take median/trimmed mean in +/-6px window so a 1px vertical rule doesn't disguise a white gutter
                window = sorted(col_ink[max(0, x - 6) : min(w, x + 7)])
                # Average of lowest 9 values in the 13px window
                score = sum(window[:9]) / 9.0
                if score < best_score:
                    best_score = score
                    best_x = x
            # A real column gutter has very low text density around it
            if best_score > 0.035:
                valid = False
                break
            split_points.append(best_x)
        if valid:
            split_points.append(w)
            for idx in range(len(split_points) - 1):
                x_a = max(0, split_points[idx] - 2)
                x_b = min(w, split_points[idx + 1] + 2)
                if x_b - x_a > 80:
                    slices.append((x_a, x_b))
            if len(slices) == ncols:
                return slices

    return [(0, w)]


def ocr_pil_image(img: Image.Image, lang: str = "eng+hin") -> Dict[str, Any]:
    """Run column-aware OCR on a PIL Image."""
    slices = detect_column_slices(img)
    if len(slices) == 1:
        text, conf = run_tesseract_tsv(img, psm=3, lang=lang)
        return {
            "text": text,
            "confidence": conf,
            "columnsDetected": 1,
            "columns": [text],
        }

    col_crops = [img.crop((x0, 0, x1, img.height)) for x0, x1 in slices]
    with ThreadPoolExecutor(max_workers=min(4, len(col_crops))) as pool:
        results = list(pool.map(lambda c_img: run_tesseract_tsv(c_img, psm=6, lang=lang), col_crops))

    col_texts: List[str] = []
    confs: List[float] = []
    for t, c in results:
        if t:
            col_texts.append(t)
            confs.append(c)

    mean_conf = round(sum(confs) / len(confs), 1) if confs else 0.0
    combined = "\n\n<<<COLUMN_BREAK>>>\n\n".join(col_texts)
    return {
        "text": combined,
        "confidence": mean_conf,
        "columnsDetected": len(slices),
        "columns": col_texts,
    }


def cmd_extract_pdf(pdf_path: str, lang: str = "eng+hin") -> Dict[str, Any]:
    try:
        doc = pymupdf.open(pdf_path)
    except Exception as exc:
        raise ValueError(f"Corrupted or unreadable PDF file: {exc}") from exc

    if doc.needs_pass:
        raise ValueError("PDF is password-protected. Please unlock the PDF before importing.")
    if len(doc) == 0:
        raise ValueError("PDF contains zero pages.")

    pages_out: List[Dict[str, Any]] = []
    ocr_pages = 0
    for idx, page in enumerate(doc):
        raw_text = (page.get_text("text") or "").strip()
        rect = page.rect
        page_images = page.get_images()
        # Mixed text + scanned image pages (e.g. sparse watermark/header < 180 chars + embedded image) get OCR too
        is_mixed_needs_ocr = len(page_images) > 0 and len(raw_text) < 180
        if len(raw_text) >= 40 and not is_mixed_needs_ocr:
            pages_out.append(
                {
                    "pageNumber": idx + 1,
                    "mode": "text",
                    "text": raw_text,
                    "confidence": 100.0,
                    "columnsDetected": 1,
                    "widthPt": round(rect.width, 2),
                    "heightPt": round(rect.height, 2),
                }
            )
        else:
            ocr_pages += 1
            pix = page.get_pixmap(dpi=300)
            img = Image.open(io.BytesIO(pix.tobytes("png")))
            ocr_res = ocr_pil_image(img, lang=lang)
            combined_text = ocr_res["text"]
            if is_mixed_needs_ocr and raw_text and raw_text not in combined_text:
                combined_text = f"{raw_text}\n\n{combined_text}".strip()
            pages_out.append(
                {
                    "pageNumber": idx + 1,
                    "mode": "ocr",
                    "text": combined_text,
                    "columns": ocr_res["columns"],
                    "confidence": ocr_res["confidence"],
                    "columnsDetected": ocr_res["columnsDetected"],
                    "widthPt": round(rect.width, 2),
                    "heightPt": round(rect.height, 2),
                }
            )

    return {
        "fileName": os.path.basename(pdf_path),
        "pageCount": len(doc),
        "ocrPages": ocr_pages,
        "lang": lang,
        "pages": pages_out,
    }


def cmd_ocr_image(img_path: str, lang: str = "eng+hin") -> Dict[str, Any]:
    with Image.open(img_path) as img:
        rgb = img.convert("RGB")
        res = ocr_pil_image(rgb, lang=lang)
        return {
            "fileName": os.path.basename(img_path),
            "width": rgb.width,
            "height": rgb.height,
            "lang": lang,
            **res,
        }


def cmd_render_png(pdf_path: str, output_dir: str, dpi: int = 300, make_zip: bool = False) -> Dict[str, Any]:
    os.makedirs(output_dir, exist_ok=True)
    doc = pymupdf.open(pdf_path)
    rendered: List[Dict[str, Any]] = []
    for idx, page in enumerate(doc):
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        file_name = f"Page_{idx + 1:02d}.png"
        out_path = os.path.join(output_dir, file_name)
        pix.save(out_path)
        rendered.append(
            {
                "pageNumber": idx + 1,
                "fileName": file_name,
                "filePath": out_path,
                "widthPx": pix.width,
                "heightPx": pix.height,
                "fileSize": os.path.getsize(out_path),
            }
        )

    zip_path = None
    bundle_zip_path = None
    if make_zip and rendered:
        zip_path = os.path.join(output_dir, f"MicroNotes_Pages_{dpi}DPI.zip")
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for item in rendered:
                zf.write(item["filePath"], arcname=item["fileName"])

        bundle_zip_path = os.path.join(output_dir, f"MicroNotes_Complete_Bundle_{dpi}DPI.zip")
        with zipfile.ZipFile(bundle_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as bzf:
            bzf.write(pdf_path, arcname=os.path.basename(pdf_path))
            for item in rendered:
                bzf.write(item["filePath"], arcname=os.path.join("png_pages", item["fileName"]))

    return {
        "pageCount": len(doc),
        "dpi": dpi,
        "pages": rendered,
        "zipPath": zip_path,
        "zipSize": os.path.getsize(zip_path) if zip_path and os.path.exists(zip_path) else 0,
        "bundleZipPath": bundle_zip_path,
        "bundleZipSize": os.path.getsize(bundle_zip_path) if bundle_zip_path and os.path.exists(bundle_zip_path) else 0,
    }


def cmd_inspect_pdf(pdf_path: str) -> Dict[str, Any]:
    doc = pymupdf.open(pdf_path)
    pages_info = []
    all_fonts = set()
    for idx, page in enumerate(doc):
        txt = (page.get_text("text") or "").strip()
        fonts = [f[3] for f in page.get_fonts(full=True)]
        for fn in fonts:
            all_fonts.add(fn)
        rect = page.rect
        pages_info.append(
            {
                "pageNumber": idx + 1,
                "widthPt": round(rect.width, 2),
                "heightPt": round(rect.height, 2),
                "textLength": len(txt),
                "isSearchableText": len(txt) > 0,
                "fontCount": len(fonts),
                "fonts": fonts,
                "imageCount": len(page.get_images()),
            }
        )
    return {
        "fileName": os.path.basename(pdf_path),
        "pageCount": len(doc),
        "uniqueFonts": sorted(all_fonts),
        "pages": pages_info,
    }


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Usage: pdf_tools.py <command> <args...>"}))
        sys.exit(1)

    cmd = sys.argv[1]
    try:
        if cmd == "extract-pdf":
            lang = sys.argv[3] if len(sys.argv) > 3 else "eng+hin"
            res = cmd_extract_pdf(sys.argv[2], lang)
        elif cmd == "ocr-image":
            lang = sys.argv[3] if len(sys.argv) > 3 else "eng+hin"
            res = cmd_ocr_image(sys.argv[2], lang)
        elif cmd == "render-png":
            pdf_path = sys.argv[2]
            out_dir = sys.argv[3]
            dpi = int(sys.argv[4]) if len(sys.argv) > 4 else 300
            make_zip = (sys.argv[5].lower() == "true") if len(sys.argv) > 5 else False
            res = cmd_render_png(pdf_path, out_dir, dpi, make_zip)
        elif cmd == "inspect-pdf":
            res = cmd_inspect_pdf(sys.argv[2])
        else:
            raise ValueError(f"Unknown command: {cmd}")
        print(json.dumps(res))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)


if __name__ == "__main__":
    main()
