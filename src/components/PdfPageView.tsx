import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Check, StickyNote, X } from 'lucide-react';
import {
  DEFAULT_TYPOGRAPHY,
  TOOL_META,
  type Annotation,
  type InteractionMode,
  type MarkStyle,
  type MarkTool,
  type Point,
  type Rect,
  type SearchMatch,
} from '../types/margin';
import {
  clampRect,
  computeCalloutBoxAnchor,
  computeDefaultCalloutKnee,
  hitTestAnnotation,
  pagePointToViewPoint,
  pageRectToViewRect,
  resizeAnnotationByHandle,
  translateAnnotation,
  viewPointToPagePoint,
  viewRectToPageRect,
  type ResizeHandle,
} from '../utils/pdfGeometry';
import { adjustInkStroke, simplifyPoints } from '../utils/strokeAssist';
import { extractPageTextLines, type TextLineBoxPt } from '../utils/pdfLoader';
import { RichTextBox } from './RichTextBox';

interface PdfPageViewProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  zoom: number; // 0.25 .. 4.0
  rotation: number; // extra user rotation: 0 | 90 | 180 | 270
  activeTool: MarkTool | null;
  interactionMode: InteractionMode;
  spacePanning: boolean;
  currentStyle: MarkStyle;
  strokeAssist: boolean;
  authorName: string;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  editingAnnotationId: string | null;
  searchMatches: SearchMatch[];
  activeSearchMatchId: string | null;
  onSelectAnnotation: (id: string | null) => void;
  onStartEditAnnotation: (id: string | null) => void;
  onCreateAnnotation: (ann: Annotation, openEditor?: boolean) => void;
  onUpdateAnnotation: (ann: Annotation, commitHistory?: boolean) => void;
  onDeleteAnnotations: (ids: string[]) => void;
  onPageVisible?: (page: number) => void;
}

interface TextSpanItem {
  id: number;
  str: string;
  left: number;
  top: number;
  fontSize: number;
  width: number;
  scaleX: number;
  angle: number;
}

type DragState =
  | { kind: 'ink'; points: Point[] }
  | { kind: 'erase'; hitIds: Set<string> }
  | { kind: 'box'; start: Point; current: Point; tool: 'textBox' | 'highlight' | 'underline' | 'strike' | 'wave' | 'replace' }
  | { kind: 'callout'; tip: Point; current: Point }
  | { kind: 'move'; annId: string; originAnn: Annotation; startPagePt: Point }
  | { kind: 'resize'; annId: string; originAnn: Annotation; corner: ResizeHandle; startPagePt: Point }
  | { kind: 'calloutTip'; annId: string; originAnn: Annotation }
  | { kind: 'calloutKnee'; annId: string; originAnn: Annotation };

function fontFamilyCss(family?: string): string {
  switch (family) {
    case 'Georgia':
      return 'Georgia, serif';
    case 'Times':
      return '"Times New Roman", Times, serif';
    case 'Courier':
      return '"JetBrains Mono", Courier, monospace';
    case 'Plus Jakarta Sans':
      return '"Plus Jakarta Sans", sans-serif';
    default:
      return 'Helvetica, Arial, sans-serif';
  }
}

function buildSquigglyPath(x: number, y: number, width: number, height: number): string {
  const amp = Math.max(1.2, Math.min(2.4, height * 0.12));
  const period = Math.max(5.5, Math.min(11, height * 0.62));
  const baseline = y + height - amp;
  const end = x + width;
  if (end <= x + 1) return '';
  let d = `M ${x.toFixed(1)} ${baseline.toFixed(1)}`;
  let cx = x;
  let dir = 1;
  while (cx < end) {
    const len = Math.min(period / 2, end - cx);
    const rise = dir * amp * Math.min(1, (2 * len) / period);
    const c1x = cx + len / 3;
    const c2x = cx + (2 * len) / 3;
    const cy = baseline + (rise * 4) / 3;
    d += ` C ${c1x.toFixed(1)} ${cy.toFixed(1)}, ${c2x.toFixed(1)} ${cy.toFixed(1)}, ${(cx + len).toFixed(1)} ${baseline.toFixed(1)}`;
    cx += len;
    dir = -dir;
  }
  return d;
}

export const PdfPageView: React.FC<PdfPageViewProps> = ({
  pdfDoc,
  pageNumber,
  zoom,
  rotation,
  activeTool,
  interactionMode,
  spacePanning,
  currentStyle,
  strokeAssist,
  authorName,
  annotations,
  selectedAnnotationId,
  editingAnnotationId,
  searchMatches,
  activeSearchMatchId,
  onSelectAnnotation,
  onStartEditAnnotation,
  onCreateAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotations,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ width: 612 * zoom, height: 792 * zoom });
  const [basePageSize, setBasePageSize] = useState({ width: 612, height: 792 });
  const [textSpans, setTextSpans] = useState<TextSpanItem[]>([]);
  const [textLinesPt, setTextLinesPt] = useState<TextLineBoxPt[]>([]);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [draftText, setDraftText] = useState('');

  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  const hasDraggedRef = useRef(false);
  const latestDraggedAnnRef = useRef<Annotation | null>(null);
  const suppressNextContainerClickRef = useRef(false);
  const suppressTrailingClick = () => {
    suppressNextContainerClickRef.current = true;
    const blockClick = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
      suppressNextContainerClickRef.current = false;
    };
    window.addEventListener('click', blockClick, { capture: true, once: true });
    window.setTimeout(() => {
      window.removeEventListener('click', blockClick, { capture: true });
      suppressNextContainerClickRef.current = false;
    }, 80);
  };

  const editingAnn = useMemo(
    () => annotations.find((a) => a.id === editingAnnotationId) ?? null,
    [annotations, editingAnnotationId]
  );

  useEffect(() => {
    if (editingAnn) {
      setDraftText(editingAnn.text);
    }
  }, [editingAnn?.id]);

  // Render PDF page canvas + text layer
  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function render() {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseUnrotated = page.getViewport({ scale: 1 });
        setBasePageSize({ width: baseUnrotated.width, height: baseUnrotated.height });

        const totalRotation = (page.rotate + rotation) % 360;
        const cssViewport = page.getViewport({ scale: zoom, rotation: totalRotation });
        setViewportSize({ width: cssViewport.width, height: cssViewport.height });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const renderViewport = page.getViewport({ scale: zoom * dpr, rotation: totalRotation });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(renderViewport.width);
        canvas.height = Math.floor(renderViewport.height);
        canvas.style.width = `${cssViewport.width}px`;
        canvas.style.height = `${cssViewport.height}px`;

        renderTask = page.render({ canvasContext: ctx, viewport: renderViewport, canvas });
        await renderTask.promise;
        if (cancelled) return;

        // Extract text layer for native selection
        const content = await page.getTextContent();
        if (cancelled) return;
        const spans: TextSpanItem[] = [];
        let idx = 0;
        for (const item of content.items) {
          if (!('str' in item) || !item.str) continue;
          const tx = pdfjsLib.Util.transform(cssViewport.transform, item.transform);
          const fontHeight = Math.hypot(tx[2], tx[3]) || Math.abs(item.height * zoom) || 12;
          const angle = Math.atan2(tx[1], tx[0]);
          const expectedWidth = item.width * zoom;
          const approxWidth = Math.max(1, item.str.length * fontHeight * 0.52);
          const scaleX = expectedWidth > 0 ? Math.min(2.2, Math.max(0.45, expectedWidth / approxWidth)) : 1;
          spans.push({
            id: idx++,
            str: item.str,
            left: tx[4],
            top: tx[5] - fontHeight * 0.88,
            fontSize: fontHeight,
            width: expectedWidth,
            scaleX,
            angle,
          });
        }
        setTextSpans(spans);

        const lines = await extractPageTextLines(page);
        if (!cancelled) setTextLinesPt(lines);
      } catch {
        // Ignore cancellation
      }
    }

    render();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore
      }
    };
  }, [pdfDoc, pageNumber, zoom, rotation]);

  const getNormalizedPagePoint = (clientX: number, clientY: number): Point => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const vx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const vy = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return viewPointToPagePoint({ x: vx, y: vy }, rotation);
  };

  const toViewPx = (pagePt: Point) => {
    const vp = pagePointToViewPoint(pagePt, rotation);
    return { x: vp.x * viewportSize.width, y: vp.y * viewportSize.height };
  };

  const toViewRectPx = (pageRect: Rect) => {
    const vr = pageRectToViewRect(pageRect, rotation);
    return {
      x: vr.x * viewportSize.width,
      y: vr.y * viewportSize.height,
      width: vr.width * viewportSize.width,
      height: vr.height * viewportSize.height,
    };
  };

  const isTextMarkupTool = activeTool ? TOOL_META[activeTool].isTextMarkup : false;
  const isDrawingOverlayActive =
    !spacePanning &&
    interactionMode !== 'pan' &&
    (activeTool === 'pen' ||
      activeTool === 'marker' ||
      activeTool === 'eraser' ||
      activeTool === 'textBox' ||
      activeTool === 'note' ||
      activeTool === 'callout' ||
      activeTool === 'insert');

  // Handle text selection markup (Highlight, Underline, Strikethrough, Squiggly, Replace)
  const handleTextLayerMouseUp = () => {
    if (!isTextMarkupTool || !activeTool || activeTool === 'eraser') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const container = containerRef.current;
    if (!container) return;

    const range = sel.getRangeAt(0);
    if (!container.contains(range.commonAncestorContainer)) return;

    const quote = sel.toString().trim();
    if (!quote) return;

    const containerRect = container.getBoundingClientRect();
    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 2 && r.height > 2
    );
    if (clientRects.length === 0) return;

    // Merge overlapping rects on the same visual line
    const viewRects: Rect[] = clientRects.map((r) => ({
      x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
      y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
      width: Math.min(1, r.width / containerRect.width),
      height: Math.min(1, r.height / containerRect.height),
    }));

    const pageRects = viewRects.map((vr) => viewRectToPageRect(vr, rotation));
    sel.removeAllRanges();

    const now = new Date().toISOString();
    const newAnn: Annotation = {
      id: `mark-${crypto.randomUUID().slice(0, 8)}`,
      page: pageNumber,
      tool: activeTool,
      style: { ...currentStyle },
      rects: pageRects,
      quote,
      text: '',
      author: authorName,
      createdAt: now,
      updatedAt: now,
      replies: [],
    };
    onCreateAnnotation(newAnn, activeTool === 'replace');
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (spacePanning || interactionMode === 'pan') return;

    if (editingAnn) {
      suppressTrailingClick();
      if (editingAnn.tool === 'textBox') {
        window.dispatchEvent(new CustomEvent('margin-commit-rich-text'));
      } else {
        commitInlineEdit();
      }
      return;
    }

    const pt = getNormalizedPagePoint(e.clientX, e.clientY);
    hasDraggedRef.current = false;
    latestDraggedAnnRef.current = null;

    // Move mode: hit-test existing annotations to drag
    if (interactionMode === 'move' && !activeTool) {
      const hit = [...annotations].reverse().find((a) => hitTestAnnotation(a, pt));
      if (hit) {
        e.stopPropagation();
        onSelectAnnotation(hit.id);
        setDrag({ kind: 'move', annId: hit.id, originAnn: hit, startPagePt: pt });
      } else {
        onSelectAnnotation(null);
      }
      return;
    }

    if (!activeTool) {
      const hit = [...annotations].reverse().find((a) => hitTestAnnotation(a, pt));
      onSelectAnnotation(hit ? hit.id : null);
      return;
    }

    if (activeTool === 'pen' || activeTool === 'marker') {
      e.preventDefault();
      setDrag({ kind: 'ink', points: [pt] });
      return;
    }

    if (activeTool === 'eraser') {
      e.preventDefault();
      const hitIds = new Set<string>();
      for (const a of annotations) {
        if (hitTestAnnotation(a, pt, 0.022)) hitIds.add(a.id);
      }
      setDrag({ kind: 'erase', hitIds });
      return;
    }

    if (activeTool === 'note') {
      e.preventDefault();
      const now = new Date().toISOString();
      const ann: Annotation = {
        id: `mark-${crypto.randomUUID().slice(0, 8)}`,
        page: pageNumber,
        tool: 'note',
        style: { ...currentStyle },
        rect: clampRect({ x: pt.x - 0.015, y: pt.y - 0.015, width: 0.032, height: 0.028 }),
        text: '',
        author: authorName,
        createdAt: now,
        updatedAt: now,
        replies: [],
      };
      suppressTrailingClick();
      onCreateAnnotation(ann, true);
      return;
    }

    if (activeTool === 'insert') {
      e.preventDefault();
      const now = new Date().toISOString();
      const ann: Annotation = {
        id: `mark-${crypto.randomUUID().slice(0, 8)}`,
        page: pageNumber,
        tool: 'insert',
        style: { ...currentStyle },
        rect: clampRect({ x: pt.x - 0.012, y: pt.y - 0.012, width: 0.024, height: 0.022 }),
        text: '',
        author: authorName,
        createdAt: now,
        updatedAt: now,
        replies: [],
      };
      suppressTrailingClick();
      onCreateAnnotation(ann, true);
      return;
    }

    if (activeTool === 'textBox') {
      e.preventDefault();
      setDrag({ kind: 'box', start: pt, current: pt, tool: 'textBox' });
      return;
    }

    if (activeTool === 'callout') {
      e.preventDefault();
      setDrag({ kind: 'callout', tip: pt, current: pt });
    }
  };

  const handleGlobalPointerMove = (e: PointerEvent) => {
    const currentDrag = dragRef.current;
    if (!currentDrag) return;
    const pt = getNormalizedPagePoint(e.clientX, e.clientY);

    if (currentDrag.kind === 'ink') {
      setDrag({ ...currentDrag, points: [...currentDrag.points, pt] });
    } else if (currentDrag.kind === 'erase') {
      const nextHits = new Set(currentDrag.hitIds);
      for (const a of annotations) {
        if (hitTestAnnotation(a, pt, 0.022)) nextHits.add(a.id);
      }
      if (nextHits.size !== currentDrag.hitIds.size) {
        setDrag({ kind: 'erase', hitIds: nextHits });
      }
    } else if (currentDrag.kind === 'box') {
      setDrag({ ...currentDrag, current: pt });
    } else if (currentDrag.kind === 'callout') {
      setDrag({ ...currentDrag, current: pt });
    } else if (currentDrag.kind === 'move') {
      const dx = pt.x - currentDrag.startPagePt.x;
      const dy = pt.y - currentDrag.startPagePt.y;
      if (!hasDraggedRef.current && Math.hypot(dx, dy) < 0.002) return;
      hasDraggedRef.current = true;
      const updated = translateAnnotation(currentDrag.originAnn, dx, dy);
      latestDraggedAnnRef.current = updated;
      onUpdateAnnotation(updated, false);
    } else if (currentDrag.kind === 'resize' && currentDrag.originAnn.rect) {
      const dx = pt.x - currentDrag.startPagePt.x;
      const dy = pt.y - currentDrag.startPagePt.y;
      if (!hasDraggedRef.current && Math.hypot(dx, dy) < 0.0015) return;
      hasDraggedRef.current = true;
      const updated = resizeAnnotationByHandle(currentDrag.originAnn, currentDrag.corner, dx, dy);
      latestDraggedAnnRef.current = updated;
      onUpdateAnnotation(updated, false);
    } else if (currentDrag.kind === 'calloutTip') {
      hasDraggedRef.current = true;
      const updated: Annotation = {
        ...currentDrag.originAnn,
        tip: pt,
        updatedAt: new Date().toISOString(),
      };
      latestDraggedAnnRef.current = updated;
      onUpdateAnnotation(updated, false);
    } else if (currentDrag.kind === 'calloutKnee') {
      hasDraggedRef.current = true;
      const updated: Annotation = {
        ...currentDrag.originAnn,
        knee: pt,
        updatedAt: new Date().toISOString(),
      };
      latestDraggedAnnRef.current = updated;
      onUpdateAnnotation(updated, false);
    }
  };

  const handleGlobalPointerUp = () => {
    const currentDrag = dragRef.current;
    if (!currentDrag) return;
    setDrag(null);

    const now = new Date().toISOString();

    if (currentDrag.kind === 'ink' && (activeTool === 'pen' || activeTool === 'marker')) {
      const raw = simplifyPoints(currentDrag.points);
      if (raw.length < 2) return;
      const adjusted = adjustInkStroke(raw, {
        kind: activeTool,
        enabled: strokeAssist,
        strokeWidthPt: currentStyle.width,
        pageWidthPt: basePageSize.width,
        pageHeightPt: basePageSize.height,
        scale: zoom,
        textLineCentersPt: textLinesPt,
      });
      const ann: Annotation = {
        id: `mark-${crypto.randomUUID().slice(0, 8)}`,
        page: pageNumber,
        tool: activeTool,
        style: { ...currentStyle },
        points: adjusted,
        text: '',
        author: authorName,
        createdAt: now,
        updatedAt: now,
        replies: [],
      };
      onCreateAnnotation(ann, false);
    } else if (currentDrag.kind === 'erase') {
      if (currentDrag.hitIds.size > 0) {
        onDeleteAnnotations(Array.from(currentDrag.hitIds));
      }
    } else if (currentDrag.kind === 'box') {
      const minX = Math.min(currentDrag.start.x, currentDrag.current.x);
      const minY = Math.min(currentDrag.start.y, currentDrag.current.y);
      const w = Math.abs(currentDrag.current.x - currentDrag.start.x);
      const h = Math.abs(currentDrag.current.y - currentDrag.start.y);
      const rect = clampRect({
        x: minX,
        y: minY,
        width: w < 0.04 ? 0.28 : w,
        height: h < 0.025 ? 0.042 : h,
      });
      const baseTypo = currentStyle.typography ?? DEFAULT_TYPOGRAPHY;
      const ann: Annotation = {
        id: `mark-${crypto.randomUUID().slice(0, 8)}`,
        page: pageNumber,
        tool: 'textBox',
        style: {
          ...currentStyle,
          typography: {
            ...baseTypo,
            resizeMode: baseTypo.resizeMode ?? 'autoHeight',
            backgroundOpacity: 0,
            borderOpacity: 0,
          },
        },
        rect,
        text: '',
        richText: { paragraphs: [{ listType: 'none', runs: [{ text: '' }] }] },
        author: authorName,
        createdAt: now,
        updatedAt: now,
        replies: [],
      };
      suppressTrailingClick();
      onCreateAnnotation(ann, true);
    } else if (currentDrag.kind === 'callout') {
      const dist = Math.hypot(
        currentDrag.current.x - currentDrag.tip.x,
        currentDrag.current.y - currentDrag.tip.y
      );
      const target =
        dist < 0.03
          ? {
              x: Math.min(0.72, currentDrag.tip.x + 0.14),
              y: Math.max(0.06, currentDrag.tip.y - 0.08),
            }
          : currentDrag.current;
      const box = clampRect({
        x: target.x,
        y: target.y - 0.04,
        width: 0.26,
        height: 0.085,
      });
      const knee = computeDefaultCalloutKnee(currentDrag.tip, box);
      const ann: Annotation = {
        id: `mark-${crypto.randomUUID().slice(0, 8)}`,
        page: pageNumber,
        tool: 'callout',
        style: {
          ...currentStyle,
          typography: currentStyle.typography ? { ...currentStyle.typography } : undefined,
        },
        rect: box,
        tip: currentDrag.tip,
        knee,
        text: '',
        author: authorName,
        createdAt: now,
        updatedAt: now,
        replies: [],
      };
      suppressTrailingClick();
      onCreateAnnotation(ann, true);
    } else if (
      currentDrag.kind === 'move' ||
      currentDrag.kind === 'resize' ||
      currentDrag.kind === 'calloutTip' ||
      currentDrag.kind === 'calloutKnee'
    ) {
      if (hasDraggedRef.current && latestDraggedAnnRef.current) {
        suppressTrailingClick();
        onUpdateAnnotation(latestDraggedAnnRef.current, true);
      }
      hasDraggedRef.current = false;
      latestDraggedAnnRef.current = null;
    }
  };

  const dragHandlersRef = useRef({
    move: handleGlobalPointerMove,
    up: handleGlobalPointerUp,
  });
  dragHandlersRef.current = {
    move: handleGlobalPointerMove,
    up: handleGlobalPointerUp,
  };

  const isDragging = drag !== null;
  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => dragHandlersRef.current.move(e);
    const onUp = () => dragHandlersRef.current.up();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging]);

  const commitInlineEdit = () => {
    if (!editingAnn) return;
    const trimmed = draftText.trim();
    if (!trimmed && (editingAnn.tool === 'textBox' || editingAnn.tool === 'callout') && !editingAnn.text) {
      // Remove empty newly-created textBox/callout on cancel/empty submit
      onDeleteAnnotations([editingAnn.id]);
    } else {
      onUpdateAnnotation(
        {
          ...editingAnn,
          text: trimmed,
          updatedAt: new Date().toISOString(),
        },
        true
      );
    }
    onStartEditAnnotation(null);
  };

  const cursorClass = spacePanning || interactionMode === 'pan'
    ? 'cursor-grab active:cursor-grabbing'
    : activeTool === 'textBox'
    ? 'cursor-text'
    : activeTool === 'pen' || activeTool === 'marker' || activeTool === 'callout'
    ? 'cursor-crosshair'
    : activeTool === 'eraser'
    ? 'cursor-cell'
    : activeTool === 'note' || activeTool === 'insert'
    ? 'cursor-copy'
    : interactionMode === 'move'
    ? 'cursor-move'
    : 'cursor-auto';

  const canInteractWithHtmlMarks =
    !spacePanning &&
    interactionMode !== 'pan' &&
    activeTool !== 'pen' &&
    activeTool !== 'marker' &&
    activeTool !== 'eraser';

  const erasingIds = drag?.kind === 'erase' ? drag.hitIds : null;

  return (
    <div
      ref={containerRef}
      data-testid={`pdf-page-${pageNumber}`}
      data-page-number={pageNumber}
      style={{ width: viewportSize.width, height: viewportSize.height }}
      onClick={(e) => {
        if (suppressNextContainerClickRef.current) {
          e.stopPropagation();
          suppressNextContainerClickRef.current = false;
          return;
        }
        if (editingAnn) {
          e.stopPropagation();
          if (editingAnn.tool === 'textBox') {
            window.dispatchEvent(new CustomEvent('margin-commit-rich-text'));
          } else {
            commitInlineEdit();
          }
          return;
        }
        if (selectedAnnotationId && !activeTool) {
          e.stopPropagation();
          onSelectAnnotation(null);
        }
      }}
      className={`relative mx-auto shrink-0 select-none bg-white shadow-[0_2px_14px_rgba(15,23,42,0.09)] ring-1 ring-slate-200/90 dark:shadow-[0_4px_24px_rgba(0,0,0,0.45)] dark:ring-slate-700/80 ${cursorClass}`}
    >
      {/* 1. PDF.js Canvas */}
      <canvas ref={canvasRef} className="block" />

      {/* 2. Search Matches Layer */}
      {searchMatches.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10">
          {searchMatches.map((m) => {
            const box = toViewRectPx(m.rect);
            const isCurrent = m.id === activeSearchMatchId;
            return (
              <div
                key={m.id}
                style={{
                  left: box.x,
                  top: box.y,
                  width: box.width,
                  height: box.height,
                }}
                className={`absolute rounded-[2px] ${
                  isCurrent
                    ? 'bg-amber-400/70 ring-2 ring-amber-500'
                    : 'bg-yellow-300/45'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* 3. Selectable PDF Text Layer (active in select mode & text markup tools) */}
      <div
        ref={textLayerRef}
        onMouseUp={handleTextLayerMouseUp}
        className={`margin-text-layer z-20 ${
          isDrawingOverlayActive || interactionMode === 'move' || interactionMode === 'pan' || spacePanning
            ? 'pointer-events-none'
            : 'pointer-events-auto'
        }`}
      >
        {textSpans.map((span) => (
          <span
            key={span.id}
            style={{
              left: `${span.left}px`,
              top: `${span.top}px`,
              fontSize: `${span.fontSize}px`,
              transform: `rotate(${span.angle}rad) scaleX(${span.scaleX})`,
            }}
          >
            {span.str}
          </span>
        ))}
      </div>

      {/* 4. Vector SVG Annotation Layer (highlights, lines, squigglies, ink strokes, callout arrows) */}
      <svg
        width={viewportSize.width}
        height={viewportSize.height}
        viewBox={`0 0 ${viewportSize.width} ${viewportSize.height}`}
        className="pointer-events-none absolute inset-0 z-30 overflow-visible"
      >
        {annotations.map((ann) => {
          const isSelected = ann.id === selectedAnnotationId;
          const isBeingErased = erasingIds?.has(ann.id) ?? false;
          const op = isBeingErased ? 0.25 : ann.style.opacity / 100;
          const strokeW = Math.max(1, ann.style.width * zoom);

          if (ann.tool === 'highlight' && ann.rects) {
            return (
              <g key={ann.id} style={{ mixBlendMode: 'multiply' }} opacity={op}>
                {ann.rects.map((r, i) => {
                  const box = toViewRectPx(r);
                  return (
                    <rect
                      key={i}
                      x={box.x}
                      y={box.y}
                      width={box.width}
                      height={box.height}
                      rx={2}
                      fill={ann.style.color}
                      stroke={isSelected ? '#4F46E5' : 'none'}
                      strokeWidth={isSelected ? 1.5 : 0}
                    />
                  );
                })}
              </g>
            );
          }

          if (ann.tool === 'underline' && ann.rects) {
            return (
              <g key={ann.id} opacity={op}>
                {ann.rects.map((r, i) => {
                  const box = toViewRectPx(r);
                  const y = box.y + box.height - 1;
                  return (
                    <line
                      key={i}
                      x1={box.x}
                      y1={y}
                      x2={box.x + box.width}
                      y2={y}
                      stroke={ann.style.color}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            );
          }

          if ((ann.tool === 'strike' || ann.tool === 'replace') && ann.rects) {
            return (
              <g key={ann.id} opacity={op}>
                {ann.rects.map((r, i) => {
                  const box = toViewRectPx(r);
                  const y = box.y + box.height / 2;
                  return (
                    <line
                      key={i}
                      x1={box.x}
                      y1={y}
                      x2={box.x + box.width}
                      y2={y}
                      stroke={ann.style.color}
                      strokeWidth={strokeW}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            );
          }

          if (ann.tool === 'wave' && ann.rects) {
            return (
              <g key={ann.id} opacity={op}>
                {ann.rects.map((r, i) => {
                  const box = toViewRectPx(r);
                  return (
                    <path
                      key={i}
                      d={buildSquigglyPath(box.x, box.y, box.width, box.height)}
                      fill="none"
                      stroke={ann.style.color}
                      strokeWidth={Math.max(1.1, strokeW)}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            );
          }

          if ((ann.tool === 'pen' || ann.tool === 'marker') && ann.points && ann.points.length >= 2) {
            const ptsStr = ann.points
              .map((p) => {
                const vp = toViewPx(p);
                return `${vp.x.toFixed(1)},${vp.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <g
                key={ann.id}
                style={ann.tool === 'marker' ? { mixBlendMode: 'multiply' } : undefined}
                opacity={op}
              >
                {isSelected && (
                  <polyline
                    points={ptsStr}
                    fill="none"
                    stroke="#4F46E5"
                    strokeWidth={strokeW + 5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.35}
                  />
                )}
                <polyline
                  points={ptsStr}
                  fill="none"
                  stroke={ann.style.color}
                  strokeWidth={strokeW}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          if (ann.tool === 'insert' && ann.rect) {
            const box = toViewRectPx(ann.rect);
            const cx = box.x + box.width / 2;
            const bottom = box.y + box.height;
            const top = box.y + 2;
            return (
              <g key={ann.id} opacity={op}>
                <polyline
                  points={`${cx - 6},${bottom} ${cx},${top} ${cx + 6},${bottom}`}
                  fill="none"
                  stroke={ann.style.color}
                  strokeWidth={Math.max(2, strokeW)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          if (ann.tool === 'callout' && ann.tip && ann.rect) {
            const knee = ann.knee ?? computeDefaultCalloutKnee(ann.tip, ann.rect);
            const anchor = computeCalloutBoxAnchor(knee, ann.rect);
            const tipPx = toViewPx(ann.tip);
            const kneePx = toViewPx(knee);
            const anchorPx = toViewPx(anchor);
            const angle = Math.atan2(tipPx.y - kneePx.y, tipPx.x - kneePx.x);
            const headLen = 9 * Math.max(0.85, zoom);
            const wing1 = {
              x: tipPx.x - headLen * Math.cos(angle + 0.44),
              y: tipPx.y - headLen * Math.sin(angle + 0.44),
            };
            const wing2 = {
              x: tipPx.x - headLen * Math.cos(angle - 0.44),
              y: tipPx.y - headLen * Math.sin(angle - 0.44),
            };
            return (
              <g key={ann.id} opacity={op}>
                <polyline
                  points={`${anchorPx.x},${anchorPx.y} ${kneePx.x},${kneePx.y} ${tipPx.x},${tipPx.y}`}
                  fill="none"
                  stroke={ann.style.color}
                  strokeWidth={Math.max(1.5, strokeW)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points={`${wing1.x},${wing1.y} ${tipPx.x},${tipPx.y} ${wing2.x},${wing2.y}`}
                  fill="none"
                  stroke={ann.style.color}
                  strokeWidth={Math.max(1.5, strokeW)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          return null;
        })}

        {/* Live drag previews */}
        {drag?.kind === 'ink' && drag.points.length >= 2 && (
          <polyline
            points={drag.points
              .map((p) => {
                const vp = toViewPx(p);
                return `${vp.x.toFixed(1)},${vp.y.toFixed(1)}`;
              })
              .join(' ')}
            fill="none"
            stroke={currentStyle.color}
            strokeWidth={Math.max(1.5, currentStyle.width * zoom)}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={currentStyle.opacity / 100}
            style={activeTool === 'marker' ? { mixBlendMode: 'multiply' } : undefined}
          />
        )}

        {drag?.kind === 'box' && (() => {
          const p1 = toViewPx(drag.start);
          const p2 = toViewPx(drag.current);
          const w = Math.abs(p2.x - p1.x);
          const h = Math.abs(p2.y - p1.y);
          if (w < 6 && h < 6) return null;
          return (
            <rect
              x={Math.min(p1.x, p2.x)}
              y={Math.min(p1.y, p2.y)}
              width={w}
              height={Math.max(18, h)}
              fill="none"
              stroke="#4F46E5"
              strokeWidth={1.25}
              strokeDasharray="4 3"
              rx={2}
            />
          );
        })()}

        {drag?.kind === 'callout' && (() => {
          const tip = toViewPx(drag.tip);
          const cur = toViewPx(drag.current);
          return (
            <g>
              <line
                x1={tip.x}
                y1={tip.y}
                x2={cur.x}
                y2={cur.y}
                stroke={currentStyle.color}
                strokeWidth={Math.max(1.5, currentStyle.width * zoom)}
                strokeDasharray="4 3"
              />
              <circle cx={tip.x} cy={tip.y} r={4} fill={currentStyle.color} />
            </g>
          );
        })()}
      </svg>

      {/* 5. Drawing / Move / Erase Capture Layer */}
      <div
        onPointerDown={handleOverlayPointerDown}
        className={`absolute inset-0 z-30 ${
          isDrawingOverlayActive || interactionMode === 'move'
            ? 'pointer-events-auto'
            : 'pointer-events-none'
        }`}
      />

      {/* 6. Interactive HTML Layer for Notes, Frameless Text, Callouts, Insert/Replace badges & Resize Handles */}
      <div className="pointer-events-none absolute inset-0 z-40">
        {annotations.map((ann) => {
          const isSelected = ann.id === selectedAnnotationId;
          const isEditing = ann.id === editingAnnotationId;
          const isBeingErased = erasingIds?.has(ann.id) ?? false;

          // Sticky Note pin
          if (ann.tool === 'note' && ann.rect) {
            const box = toViewRectPx(ann.rect);
            return (
              <div
                key={ann.id}
                style={{ left: box.x, top: box.y, opacity: isBeingErased ? 0.3 : 1 }}
                className="pointer-events-auto absolute"
              >
                <button
                  type="button"
                  aria-label={ann.text ? `Sticky note: ${ann.text}` : 'Sticky note'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                    onStartEditAnnotation(ann.id);
                  }}
                  style={{
                    backgroundColor: ann.style.color,
                    opacity: ann.style.opacity / 100,
                  }}
                  className={`flex h-7 w-7 items-center justify-center rounded-md text-slate-900 shadow-sm transition-transform hover:scale-105 ${
                    isSelected ? 'ring-2 ring-indigo-600 ring-offset-1' : 'ring-1 ring-black/15'
                  }`}
                >
                  <StickyNote className="h-4 w-4" />
                </button>
                {isEditing && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-8 z-50 w-64 rounded-lg border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-[#1E222B] ${
                      box.x > viewportSize.width * 0.55 ? 'right-0' : 'left-0'
                    }`}
                  >
                    <textarea
                      autoFocus
                      rows={3}
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') commitInlineEdit();
                        if (e.key === 'Escape') onStartEditAnnotation(null);
                      }}
                      placeholder="Write a sticky note..."
                      aria-label="Sticky note text"
                      className="w-full resize-none rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="mt-2 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onStartEditAnnotation(null)}
                        className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={commitInlineEdit}
                        className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        <Check className="h-3 w-3" />
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          }

          // Insert Text caret & Replace Text inline popover
          if (
            (ann.tool === 'insert' && ann.rect) ||
            (ann.tool === 'replace' && ann.rects && ann.rects.length > 0)
          ) {
            const anchorRect = ann.tool === 'insert' ? ann.rect! : ann.rects![ann.rects!.length - 1];
            const box = toViewRectPx(anchorRect);
            return (
              <div
                key={ann.id}
                style={{ left: box.x + box.width + 4, top: Math.max(0, box.y - 4) }}
                className="pointer-events-auto absolute"
              >
                {ann.text && !isEditing && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAnnotation(ann.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onStartEditAnnotation(ann.id);
                    }}
                    style={{ borderColor: ann.style.color }}
                    className={`max-w-[200px] truncate rounded border bg-white/95 px-2 py-0.5 text-[11px] font-medium text-slate-800 shadow-sm dark:bg-slate-900/95 dark:text-slate-100 ${
                      isSelected ? 'ring-2 ring-indigo-500' : ''
                    }`}
                  >
                    {ann.tool === 'replace' ? `→ ${ann.text}` : `+ ${ann.text}`}
                  </button>
                )}
                {isEditing && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="w-60 rounded-lg border border-slate-200 bg-white p-2.5 shadow-lg dark:border-slate-700 dark:bg-[#1E222B]"
                  >
                    <p className="mb-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {ann.tool === 'replace' ? 'Replacement Suggestion' : 'Insert Text'}
                    </p>
                    <input
                      autoFocus
                      type="text"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitInlineEdit();
                        if (e.key === 'Escape') onStartEditAnnotation(null);
                      }}
                      placeholder={ann.tool === 'replace' ? 'Replace with...' : 'Text to insert...'}
                      aria-label={ann.tool === 'replace' ? 'Replacement suggestion' : 'Text to insert'}
                      className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <div className="mt-2 flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => onStartEditAnnotation(null)}
                        className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={commitInlineEdit}
                        className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          }

          // Figma-style Rich Text Box (`textBox`) — dynamic word wrap, 3 sizing modes, rich inline formatting
          if (ann.tool === 'textBox' && ann.rect) {
            const box = toViewRectPx(ann.rect);
            return (
              <RichTextBox
                key={ann.id}
                ann={ann}
                box={box}
                viewportSize={viewportSize}
                zoom={zoom}
                rotation={rotation}
                pageContainerRef={containerRef}
                isSelected={isSelected}
                isEditing={isEditing}
                isBeingErased={isBeingErased}
                canInteract={canInteractWithHtmlMarks}
                onSelect={() => onSelectAnnotation(ann.id)}
                onStartEdit={() => onStartEditAnnotation(ann.id)}
                onFinishEdit={() => onStartEditAnnotation(null)}
                onUpdate={onUpdateAnnotation}
                onDelete={() => onDeleteAnnotations([ann.id])}
                onStartMove={(e, measuredOrigin) => {
                  hasDraggedRef.current = false;
                  latestDraggedAnnRef.current = null;
                  const pt = getNormalizedPagePoint(e.clientX, e.clientY);
                  setDrag({ kind: 'move', annId: ann.id, originAnn: measuredOrigin, startPagePt: pt });
                }}
                onStartResize={(e, handle, measuredOrigin) => {
                  hasDraggedRef.current = false;
                  latestDraggedAnnRef.current = null;
                  const pt = getNormalizedPagePoint(e.clientX, e.clientY);
                  setDrag({
                    kind: 'resize',
                    annId: ann.id,
                    originAnn: measuredOrigin,
                    corner: handle,
                    startPagePt: pt,
                  });
                }}
              />
            );
          }

          // Callout Box (keeps box fill, border, arrow tip & bend knee)
          if (ann.tool === 'callout' && ann.rect) {
            const box = toViewRectPx(ann.rect);
            const typo = ann.style.typography;
            const bgAlpha = (typo?.backgroundOpacity ?? 92) / 100;
            const borderAlpha = (typo?.borderOpacity ?? 100) / 100;
            const fillHex = typo?.fill ?? '#ffffff';
            const fontSizePx = (typo?.size ?? 13) * zoom;

            const rInt = parseInt(fillHex.slice(1, 3), 16) || 255;
            const gInt = parseInt(fillHex.slice(3, 5), 16) || 255;
            const bInt = parseInt(fillHex.slice(5, 7), 16) || 255;

            const showHandles = isSelected && canInteractWithHtmlMarks && !isEditing;

            return (
              <React.Fragment key={ann.id}>
                <div
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.width,
                    height: box.height,
                    backgroundColor: `rgba(${rInt},${gInt},${bInt},${bgAlpha})`,
                    borderColor: borderAlpha > 0 ? ann.style.color : 'transparent',
                    borderWidth: borderAlpha > 0 ? Math.max(1, ann.style.width * zoom) : 0,
                    opacity: isBeingErased ? 0.25 : ann.style.opacity / 100,
                  }}
                  onPointerDown={(e) => {
                    if (!canInteractWithHtmlMarks || isEditing || e.button !== 0) return;
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                    hasDraggedRef.current = false;
                    latestDraggedAnnRef.current = null;
                    const pt = getNormalizedPagePoint(e.clientX, e.clientY);
                    setDrag({ kind: 'move', annId: ann.id, originAnn: ann, startPagePt: pt });
                  }}
                  onClick={(e) => {
                    if (!canInteractWithHtmlMarks) return;
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                  }}
                  onDoubleClick={(e) => {
                    if (!canInteractWithHtmlMarks) return;
                    e.stopPropagation();
                    onSelectAnnotation(ann.id);
                    onStartEditAnnotation(ann.id);
                  }}
                  className={`absolute rounded-[4px] border p-1.5 transition-shadow ${
                    canInteractWithHtmlMarks ? 'pointer-events-auto' : 'pointer-events-none'
                  } ${isSelected ? 'ring-2 ring-indigo-500 ring-offset-1' : ''}`}
                >
                  {isEditing ? (
                    <div
                      className="flex h-full flex-col"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <textarea
                        autoFocus
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') commitInlineEdit();
                          if (e.key === 'Escape') commitInlineEdit();
                        }}
                        placeholder="Callout text..."
                        aria-label="Callout text"
                        style={{
                          color: ann.style.color,
                          fontSize: `${fontSizePx}px`,
                          fontFamily: fontFamilyCss(typo?.family),
                          textAlign: typo?.alignment ?? 'left',
                        }}
                        className="h-full w-full resize-none bg-transparent leading-snug focus:outline-none"
                      />
                      <div className="mt-1 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={commitInlineEdit}
                          className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white shadow-sm hover:bg-indigo-700"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        color: ann.style.color,
                        fontSize: `${fontSizePx}px`,
                        fontFamily: fontFamilyCss(typo?.family),
                        textAlign: typo?.alignment ?? 'left',
                      }}
                      className="h-full w-full overflow-hidden whitespace-pre-wrap break-words leading-snug"
                    >
                      {ann.text || (
                        <span className="italic opacity-50">Double-click to edit</span>
                      )}
                    </div>
                  )}

                  {/* Resize corner handles */}
                  {showHandles && (
                    <>
                      {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                        <button
                          key={corner}
                          type="button"
                          aria-label={`Resize ${corner}`}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            hasDraggedRef.current = false;
                            latestDraggedAnnRef.current = null;
                            const pt = getNormalizedPagePoint(e.clientX, e.clientY);
                            setDrag({
                              kind: 'resize',
                              annId: ann.id,
                              originAnn: ann,
                              corner,
                              startPagePt: pt,
                            });
                          }}
                          className={`absolute h-2.5 w-2.5 rounded-full border border-indigo-600 bg-white shadow-sm ${
                            corner === 'nw'
                              ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                              : corner === 'ne'
                              ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                              : corner === 'sw'
                              ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                              : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                          }`}
                        />
                      ))}
                    </>
                  )}
                </div>

                {/* Callout Tip & Knee Drag Handles */}
                {showHandles && ann.tip && (
                  <>
                    {(() => {
                      const tipPx = toViewPx(ann.tip);
                      const knee = ann.knee ?? computeDefaultCalloutKnee(ann.tip, ann.rect);
                      const kneePx = toViewPx(knee);
                      return (
                        <>
                          <button
                            type="button"
                            aria-label="Move callout arrow tip"
                            style={{ left: tipPx.x - 5, top: tipPx.y - 5 }}
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              hasDraggedRef.current = false;
                              latestDraggedAnnRef.current = null;
                              setDrag({ kind: 'calloutTip', annId: ann.id, originAnn: ann });
                            }}
                            className="pointer-events-auto absolute h-2.5 w-2.5 cursor-move rounded-full border border-indigo-600 bg-white shadow-sm"
                          />
                          <button
                            type="button"
                            aria-label="Move callout bend point"
                            style={{ left: kneePx.x - 5, top: kneePx.y - 5 }}
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              hasDraggedRef.current = false;
                              latestDraggedAnnRef.current = null;
                              setDrag({ kind: 'calloutKnee', annId: ann.id, originAnn: ann });
                            }}
                            className="pointer-events-auto absolute h-2.5 w-2.5 cursor-move rounded-full border border-indigo-600 bg-indigo-100 shadow-sm"
                          />
                        </>
                      );
                    })()}
                  </>
                )}
              </React.Fragment>
            );
          }

          return null;
        })}
      </div>

      {/* Floating selection dismissal pill if user clicked a text-markup without inspector */}
      {selectedAnnotationId && !editingAnnotationId && (() => {
        const selAnn = annotations.find((a) => a.id === selectedAnnotationId);
        if (!selAnn || (selAnn.tool !== 'highlight' && selAnn.tool !== 'underline' && selAnn.tool !== 'strike' && selAnn.tool !== 'wave')) {
          return null;
        }
        const firstRect = selAnn.rects?.[0];
        if (!firstRect) return null;
        const box = toViewRectPx(firstRect);
        return (
          <div
            style={{
              left: Math.max(8, Math.min(viewportSize.width - 170, box.x)),
              top: Math.max(8, box.y - 36),
            }}
            className="pointer-events-auto absolute z-50 flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-xs shadow-md backdrop-blur dark:border-slate-700 dark:bg-[#1E222B]/95"
          >
            <span className="font-medium text-slate-800 dark:text-slate-100">
              {TOOL_META[selAnn.tool].label}
            </span>
            <button
              type="button"
              onClick={() => onDeleteAnnotations([selAnn.id])}
              className="ml-1 rounded px-1.5 py-0.5 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
            >
              Delete
            </button>
            <button
              type="button"
              aria-label="Deselect annotation"
              onClick={() => onSelectAnnotation(null)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })()}
    </div>
  );
};
