'use client';

import React from 'react';
import {
  LayoutBlock,
  LayoutResult,
  MM_TO_PX,
  PackedPage,
  resolveFontCss,
} from '@/lib/layout/paginator';
import { Project } from '@/types/micro-notes';

function sanitizeClientSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:');
}

interface A4PagePreviewProps {
  project: Project;
  layout: LayoutResult;
  page: PackedPage;
  zoom: number; // e.g. 0.5, 0.75, 1, 1.25, 1.5
  selectedEntryId: string | null;
  onSelectEntry?: (entryId: string) => void;
  onDragEntryOffset?: (entryId: string, dx: number, dy: number) => void;
}

export function A4PagePreview({
  project,
  layout,
  page,
  zoom,
  selectedEntryId,
  onSelectEntry,
  onDragEntryOffset,
}: A4PagePreviewProps) {
  const dragRef = React.useRef<{
    entryId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const startBlockDrag = (
    ev: React.PointerEvent<HTMLDivElement>,
    entryId: string,
    origX: number,
    origY: number
  ) => {
    if (!onDragEntryOffset || selectedEntryId !== entryId) return;
    ev.stopPropagation();
    dragRef.current = {
      entryId,
      startX: ev.clientX,
      startY: ev.clientY,
      origX,
      origY,
    };
    const handleMove = (mv: PointerEvent) => {
      if (!dragRef.current) return;
      const deltaX = Math.round((mv.clientX - dragRef.current.startX) / zoom);
      const deltaY = Math.round((mv.clientY - dragRef.current.startY) / zoom);
      const snap = project.pageSettings.snapToGrid ? 4 : 1;
      const nx = Math.round((dragRef.current.origX + deltaX) / snap) * snap;
      const ny = Math.round((dragRef.current.origY + deltaY) / snap) * snap;
      onDragEntryOffset(dragRef.current.entryId, Math.max(-40, Math.min(40, nx)), Math.max(-40, Math.min(40, ny)));
    };
    const handleUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };
  const ps = project.pageSettings;
  const baseWidthPx = ps.widthMm * MM_TO_PX;
  const baseHeightPx = ps.heightMm * MM_TO_PX;
  const accent = ps.printMonochrome ? '#000000' : ps.accentColor;
  const headerFont = resolveFontCss(project.textStyle.fontFamily);

  const renderBlock = (block: LayoutBlock) => {
    const s = block.style;
    const isSelected = selectedEntryId === block.entryId;
    const fontCss = resolveFontCss(s.fontFamily);

    const commonStyle: React.CSSProperties = {
      fontFamily: fontCss,
      fontSize: `${s.fontSizePt}pt`,
      lineHeight: s.lineHeight,
      letterSpacing: `${s.letterSpacing}px`,
      color: s.textColor,
      backgroundColor: s.highlightColor !== 'transparent' ? s.highlightColor : undefined,
      textAlign: s.textAlign,
      padding: `${s.paddingPx}px`,
      margin: `${s.marginPx}px 0 ${s.paragraphSpacing}px 0`,
      fontWeight: s.bold ? 700 : 400,
      fontStyle: s.italic ? 'italic' : 'normal',
      textDecoration: s.underline ? 'underline' : 'none',
      transform: s.offsetX || s.offsetY ? `translate(${s.offsetX}px, ${s.offsetY}px)` : undefined,
      wordWrap: 'break-word',
      overflowWrap: 'anywhere',
      wordBreak: 'break-word',
      hyphens: 'auto',
      cursor: isSelected && onDragEntryOffset ? 'move' : onSelectEntry ? 'pointer' : 'default',
      outline: isSelected ? '1.5px solid #2563EB' : undefined,
      outlineOffset: isSelected ? '1px' : undefined,
      borderRadius: isSelected ? '2px' : undefined,
    };

    const dragProps = {
      onClick: () => onSelectEntry?.(block.entryId),
      onPointerDown: (ev: React.PointerEvent<HTMLDivElement>) =>
        startBlockDrag(ev, block.entryId, s.offsetX, s.offsetY),
    };

    if (block.kind === 'question-header') {
      return (
        <div
          key={block.id}
          {...dragProps}
          style={{
            ...commonStyle,
            borderTop: `1px solid ${accent}`,
            paddingTop: '3px',
            marginTop: '2px',
          }}
        >
          {block.moduleName && (
            <div
              style={{
                fontSize: `${Math.max(7, s.fontSizePt * 0.85)}pt`,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.4px',
                color: accent,
                marginBottom: '1.5px',
              }}
            >
              {block.moduleName}
            </div>
          )}
          {block.title && (
            <div
              style={{
                fontSize: `${s.fontSizePt >= 12 ? Math.max(8, s.fontSizePt * 0.9) : s.headingSizePt}pt`,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: accent,
                marginBottom: '2px',
                lineHeight: 1.18,
                overflowWrap: 'anywhere',
              }}
            >
              {block.title}
            </div>
          )}
          <div style={{ fontWeight: 700, lineHeight: 1.22 }}>{block.text}</div>
          <div
            style={{
              fontSize: `${Math.max(7, s.fontSizePt * 0.88)}pt`,
              marginTop: '1.5px',
              display: 'flex',
              justifyContent: 'space-between',
              borderBottom: '0.6px solid #cbd5e1',
              paddingBottom: '1.5px',
            }}
          >
            <span>
              <strong>Marks:</strong> {block.marks ?? 8}
            </span>
            <span style={{ fontWeight: 700 }}>Answer:</span>
          </div>
        </div>
      );
    }

    if (block.kind === 'continuation-header') {
      return (
        <div
          key={block.id}
          onClick={() => onSelectEntry?.(block.entryId)}
          style={{
            fontFamily: fontCss,
            fontSize: `${Math.max(7, s.fontSizePt * 0.88)}pt`,
            fontWeight: 700,
            fontStyle: 'italic',
            color: accent,
            borderBottom: '0.5px solid #cbd5e1',
            marginBottom: '3px',
            paddingBottom: '1px',
            cursor: onSelectEntry ? 'pointer' : 'default',
          }}
        >
          {block.text}
        </div>
      );
    }

    if (block.kind === 'section-heading') {
      return (
        <div
          key={block.id}
          onClick={() => onSelectEntry?.(block.entryId)}
          style={{
            ...commonStyle,
            fontWeight: 700,
            color: accent,
            marginTop: `${Math.max(2, s.paragraphSpacing + 1)}px`,
            marginBottom: '1.5px',
          }}
        >
          {block.text}
        </div>
      );
    }

    if (block.kind === 'formula') {
      return (
        <div
          key={block.id}
          onClick={() => onSelectEntry?.(block.entryId)}
          style={{
            ...commonStyle,
            fontWeight: 600,
            padding: '2px 4px',
            borderLeft: `1.5px solid ${accent}`,
            backgroundColor: ps.printMonochrome ? '#f8fafc' : '#eff6ff',
          }}
        >
          {block.text}
        </div>
      );
    }

    if (block.kind === 'list-item') {
      return (
        <div
          key={block.id}
          onClick={() => onSelectEntry?.(block.entryId)}
          style={{
            ...commonStyle,
            paddingLeft: `${s.paddingPx + 5}px`,
          }}
        >
          {block.text}
        </div>
      );
    }

    if (block.kind === 'diagram' && block.diagram) {
      const d = block.diagram;
      const alignItems = d.align === 'left' ? 'flex-start' : d.align === 'right' ? 'flex-end' : 'center';
      const wPct = Math.min(100, Math.max(30, d.widthPercent || 85));
      return (
        <div
          key={block.id}
          onClick={() => onSelectEntry?.(block.entryId)}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems,
            margin: '4px 0',
            transform: `translate(${d.offsetX || 0}px, ${d.offsetY || 0}px)`,
            cursor: onSelectEntry ? 'pointer' : 'default',
            outline: isSelected ? '1.5px solid #2563EB' : undefined,
          }}
        >
          {d.type === 'svg' && d.svgMarkup ? (
            <div style={{ width: `${wPct}%` }} dangerouslySetInnerHTML={{ __html: sanitizeClientSvg(d.svgMarkup) }} />
          ) : d.url ? (
            <img
              src={d.url}
              alt={d.caption || 'Diagram'}
              style={{
                width: `${wPct}%`,
                height: 'auto',
                maxHeight: '220px',
                objectFit: 'contain',
                border: '0.5px solid #cbd5e1',
              }}
            />
          ) : null}
          {d.caption && (
            <div
              style={{
                fontSize: `${Math.max(7, s.fontSizePt * 0.84)}pt`,
                fontStyle: 'italic',
                marginTop: '2px',
                textAlign: 'center',
                fontFamily: fontCss,
              }}
            >
              {d.caption}
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={block.id} onClick={() => onSelectEntry?.(block.entryId)} style={commonStyle}>
        {block.text}
      </div>
    );
  };

  return (
    <div
      style={{
        width: `${baseWidthPx * zoom}px`,
        height: `${baseHeightPx * zoom}px`,
        position: 'relative',
        flexShrink: 0,
      }}
      className="shadow-lg ring-1 ring-slate-300 bg-white transition-all duration-150"
    >
      <div
        style={{
          width: `${ps.widthMm}mm`,
          height: `${ps.heightMm}mm`,
          padding: `${ps.marginTopMm}mm ${ps.marginRightMm}mm ${ps.marginBottomMm}mm ${ps.marginLeftMm}mm`,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          boxSizing: 'border-box',
          backgroundColor: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          backgroundImage: ps.showGrid
            ? 'linear-gradient(to right, rgba(37,99,235,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.09) 1px, transparent 1px)'
            : undefined,
          backgroundSize: ps.showGrid ? '5mm 5mm' : undefined,
        }}
      >
        {ps.showHeaderTitle && (
          <div
            style={{
              height: `${layout.headerHeightMm}mm`,
              borderBottom: '0.7px solid #94a3b8',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '8pt',
              fontFamily: headerFont,
              color: '#0f172a',
              marginBottom: '1.5mm',
              flexShrink: 0,
            }}
          >
            <span style={{ fontWeight: 700 }} className="truncate max-w-[60%]">
              {project.title}
            </span>
            <span className="truncate max-w-[38%]">{project.subject || 'Micro Notes · A4 Study Sheet'}</span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexDirection: 'row',
            flex: 1,
            alignItems: 'flex-start',
          }}
        >
          {page.columns.map((col, idx) => {
            const hasRight = idx < page.columns.length - 1;
            const dividerStyle: React.CSSProperties =
              ps.showColumnDividers && hasRight
                ? {
                    borderRight: '0.6px solid #94a3b8',
                    paddingRight: `${ps.columnGapMm / 2}mm`,
                    marginRight: `${ps.columnGapMm / 2}mm`,
                  }
                : hasRight
                  ? { marginRight: `${ps.columnGapMm}mm` }
                  : {};

            return (
              <div
                key={col.columnIndex}
                style={{
                  width: `${layout.columnWidthMm}mm`,
                  height: `${layout.columnHeightMm}mm`,
                  overflow: 'hidden',
                  boxSizing: 'content-box',
                  ...dividerStyle,
                }}
              >
                {col.blocks.map(renderBlock)}
              </div>
            );
          })}
        </div>

        {ps.showPageNumbers && (
          <div
            style={{
              height: `${layout.footerHeightMm}mm`,
              borderTop: '0.5px solid #cbd5e1',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '7.5pt',
              fontFamily: headerFont,
              color: '#334155',
              marginTop: '1.5mm',
              flexShrink: 0,
            }}
          >
            <span>Micro Notes Maker · A4 (210 × 297 mm)</span>
            <span>
              Page {page.pageNumber} of {layout.totalPages}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
