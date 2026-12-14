import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import {
  DEFAULT_TYPOGRAPHY,
  type Annotation,
  type FontFamilyOption,
  type FontWeightOption,
  type MarkStyle,
  type Rect,
  type RichParagraph,
  type RichRunStyle,
  type RichTextDocument,
  type TextAlignment,
  type TextResizeMode,
} from '../types/margin';
import { clampRect, viewRectToPageRect, type ResizeHandle } from '../utils/pdfGeometry';
import {
  applyAlignmentToRange,
  applyStyleToAll,
  applyStyleToRange,
  clearFormattingInRange,
  domRootToRichText,
  fontFamilyToCss,
  getAnnotationRichText,
  getSelectionFormatState,
  resolveRunEffectiveStyle,
  richTextToPlainText,
  sanitizeLinkUrl,
  toggleListTypeInRange,
} from '../utils/richText';
import { RichTextToolbar } from './RichTextToolbar';

interface RichTextBoxProps {
  ann: Annotation;
  box: { x: number; y: number; width: number; height: number };
  viewportSize: { width: number; height: number };
  zoom: number;
  rotation: number;
  pageContainerRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
  isEditing: boolean;
  isBeingErased: boolean;
  canInteract: boolean;
  onSelect: () => void;
  onStartEdit: () => void;
  onFinishEdit: () => void;
  onUpdate: (next: Annotation, commitHistory?: boolean) => void;
  onDelete: () => void;
  onStartMove: (e: React.PointerEvent<HTMLDivElement>, measuredOrigin: Annotation) => void;
  onStartResize: (
    e: React.PointerEvent<HTMLButtonElement>,
    handle: ResizeHandle,
    measuredOrigin: Annotation
  ) => void;
}

function getSelectionOffsetsInRoot(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
    return null;
  }

  const blockEls = Array.from(root.querySelectorAll('[data-rich-block="1"]'));
  if (blockEls.length === 0) {
    const pre = document.createRange();
    pre.selectNodeContents(root);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().replace(/\u200B/g, '').length;
    const preEnd = document.createRange();
    preEnd.selectNodeContents(root);
    preEnd.setEnd(range.endContainer, range.endOffset);
    const end = preEnd.toString().replace(/\u200B/g, '').length;
    return { start: Math.min(start, end), end: Math.max(start, end) };
  }

  const measureOffset = (targetNode: Node, targetOffset: number): number => {
    let total = 0;
    for (let i = 0; i < blockEls.length; i++) {
      const blk = blockEls[i];
      if (blk === targetNode || blk.contains(targetNode)) {
        const r = document.createRange();
        r.selectNodeContents(blk);
        r.setEnd(targetNode, targetOffset);
        total += r.toString().replace(/\u200B/g, '').length;
        return total;
      }
      total += (blk.textContent ?? '').replace(/\u200B/g, '').length;
      if (i < blockEls.length - 1) total += 1; // '\n'
    }
    return total;
  };

  const a = measureOffset(range.startContainer, range.startOffset);
  const b = measureOffset(range.endContainer, range.endOffset);
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

function restoreSelectionOffsetsInRoot(root: HTMLElement, start: number, end: number) {
  const sel = window.getSelection();
  if (!sel) return;
  const blockEls = Array.from(root.querySelectorAll('[data-rich-block="1"]'));
  if (blockEls.length === 0) return;

  const findPoint = (targetOffset: number): { node: Node; offset: number } => {
    let cursor = 0;
    for (let i = 0; i < blockEls.length; i++) {
      const blk = blockEls[i];
      const blkText = (blk.textContent ?? '').replace(/\u200B/g, '');
      const blkEnd = cursor + blkText.length;
      if (targetOffset <= blkEnd || i === blockEls.length - 1) {
        const localTarget = Math.max(0, Math.min(blkText.length, targetOffset - cursor));
        const walker = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
        let walked = 0;
        let lastText: Text | null = null;
        while (walker.nextNode()) {
          const tn = walker.currentNode as Text;
          lastText = tn;
          const raw = tn.textContent ?? '';
          const cleanLen = raw.replace(/\u200B/g, '').length;
          if (walked + cleanLen >= localTarget) {
            const need = localTarget - walked;
            // Map clean offset back to raw offset accounting for zero-width spaces
            let rawIdx = 0;
            let seenClean = 0;
            while (rawIdx < raw.length && seenClean < need) {
              if (raw[rawIdx] !== '\u200B') seenClean++;
              rawIdx++;
            }
            return { node: tn, offset: rawIdx };
          }
          walked += cleanLen;
        }
        if (lastText) {
          return { node: lastText, offset: lastText.length };
        }
        return { node: blk, offset: 0 };
      }
      cursor = blkEnd + 1;
    }
    return { node: root, offset: root.childNodes.length };
  };

  try {
    const pStart = findPoint(start);
    const pEnd = findPoint(end);
    const range = document.createRange();
    range.setStart(pStart.node, pStart.offset);
    range.setEnd(pEnd.node, pEnd.offset);
    sel.removeAllRanges();
    sel.addRange(range);
  } catch {
    // Ignore selection restoration edge cases
  }
}

/**
 * Safely populates the contentEditable container from a structured RichTextDocument
 * using ONLY DOM creation APIs and textContent (never raw innerHTML).
 */
function populateEditorDom(
  root: HTMLElement,
  doc: RichTextDocument,
  baseStyle: MarkStyle,
  zoom: number
) {
  root.replaceChildren();
  const typo = baseStyle.typography ?? DEFAULT_TYPOGRAPHY;
  const lineHeight = typo.lineHeight ?? 1.35;

  let i = 0;
  while (i < doc.paragraphs.length) {
    const p = doc.paragraphs[i];
    if (p.listType === 'bullet' || p.listType === 'number') {
      const listEl = document.createElement(p.listType === 'bullet' ? 'ul' : 'ol');
      listEl.className =
        p.listType === 'bullet'
          ? 'list-disc pl-5 m-0'
          : 'list-decimal pl-5 m-0';
      const currentType = p.listType;
      while (i < doc.paragraphs.length && doc.paragraphs[i].listType === currentType) {
        const li = createParagraphElement('li', doc.paragraphs[i], baseStyle, zoom, lineHeight);
        listEl.appendChild(li);
        i++;
      }
      root.appendChild(listEl);
    } else {
      const div = createParagraphElement('div', p, baseStyle, zoom, lineHeight);
      root.appendChild(div);
      i++;
    }
  }
}

function createParagraphElement(
  tag: 'div' | 'li',
  p: RichParagraph,
  baseStyle: MarkStyle,
  zoom: number,
  lineHeight: number
): HTMLElement {
  const el = document.createElement(tag);
  el.setAttribute('data-rich-block', '1');
  el.setAttribute('data-list-type', p.listType);
  const typo = baseStyle.typography ?? DEFAULT_TYPOGRAPHY;
  const align = p.alignment ?? typo.alignment ?? 'left';
  if (p.alignment) el.setAttribute('data-align', p.alignment);
  el.style.textAlign = align;
  el.style.lineHeight = String(lineHeight);
  el.style.minHeight = `${(typo.size || 16) * zoom * lineHeight}px`;

  const hasText = p.runs.some((r) => r.text.length > 0);
  if (!hasText) {
    el.appendChild(document.createElement('br'));
    return el;
  }

  for (const run of p.runs) {
    if (!run.text) continue;
    const eff = resolveRunEffectiveStyle(run.style, baseStyle);
    const span = document.createElement(run.style?.link ? 'a' : 'span');
    if (run.style?.family) span.setAttribute('data-font-family', run.style.family);
    if (run.style?.size !== undefined) span.setAttribute('data-font-size', String(run.style.size));
    if (run.style?.weight !== undefined) span.setAttribute('data-font-weight', String(run.style.weight));
    if (run.style?.bold !== undefined) span.setAttribute('data-bold', run.style.bold ? '1' : '0');
    if (run.style?.italic !== undefined) span.setAttribute('data-italic', run.style.italic ? '1' : '0');
    if (run.style?.underline !== undefined) span.setAttribute('data-underline', run.style.underline ? '1' : '0');
    if (run.style?.strikethrough !== undefined) span.setAttribute('data-strike', run.style.strikethrough ? '1' : '0');
    if (run.style?.color) span.setAttribute('data-color', run.style.color);
    if (run.style?.opacity !== undefined) span.setAttribute('data-opacity', String(run.style.opacity));
    if (run.style?.letterSpacing !== undefined) {
      span.setAttribute('data-letter-spacing', String(run.style.letterSpacing));
    }
    if (run.style?.link) {
      const safe = sanitizeLinkUrl(run.style.link);
      if (safe) {
        span.setAttribute('data-link', safe);
        span.setAttribute('href', safe);
      }
    }

    span.style.fontFamily = fontFamilyToCss(eff.family);
    span.style.fontSize = `${eff.size * zoom}px`;
    span.style.fontWeight = String(eff.bold ? 700 : eff.weight);
    span.style.fontStyle = eff.italic ? 'italic' : 'normal';
    const decs: string[] = [];
    if (eff.underline || eff.link) decs.push('underline');
    if (eff.strikethrough) decs.push('line-through');
    span.style.textDecoration = decs.length > 0 ? decs.join(' ') : 'none';
    span.style.color = eff.link && !run.style?.color ? '#2563eb' : eff.color;
    span.style.opacity = String(eff.opacity / 100);
    span.style.letterSpacing = `${eff.letterSpacing * zoom}px`;
    span.textContent = run.text;
    el.appendChild(span);
  }
  return el;
}

export const RichTextBox: React.FC<RichTextBoxProps> = ({
  ann,
  box,
  viewportSize,
  zoom,
  rotation,
  pageContainerRef,
  isSelected,
  isEditing,
  isBeingErased,
  canInteract,
  onSelect,
  onStartEdit,
  onFinishEdit,
  onUpdate,
  onDelete,
  onStartMove,
  onStartResize,
}) => {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const typo = ann.style.typography ?? DEFAULT_TYPOGRAPHY;
  const resizeMode: TextResizeMode = typo.resizeMode ?? 'autoHeight';
  const lineHeight = typo.lineHeight ?? 1.35;
  const richDoc = useMemo(() => getAnnotationRichText(ann), [ann]);

  // Saved character selection range inside editor so toolbar dropdowns / inputs keep exact range
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  const [selectionTick, setSelectionTick] = useState(0);
  const [isOverflowing, setIsOverflowing] = useState(false);

  // Local editing undo/redo stack for rich formatting + typing inside contentEditable
  const editHistoryRef = useRef<{ past: RichTextDocument[]; future: RichTextDocument[] }>({
    past: [],
    future: [],
  });
  const liveDocRef = useRef<RichTextDocument>(richDoc);

  // Populate contentEditable DOM when entering editing mode
  const wasEditingRef = useRef(false);
  useLayoutEffect(() => {
    if (isEditing && editorRef.current) {
      if (!wasEditingRef.current) {
        const initialDoc = getAnnotationRichText(ann);
        liveDocRef.current = initialDoc;
        editHistoryRef.current = { past: [], future: [] };
        populateEditorDom(editorRef.current, initialDoc, ann.style, zoom);
        editorRef.current.focus();
        const len = richTextToPlainText(initialDoc).length;
        selectionRef.current = { start: len, end: len };
        restoreSelectionOffsetsInRoot(editorRef.current, len, len);
        setSelectionTick((t) => t + 1);
      }
    }
    wasEditingRef.current = isEditing;
  }, [isEditing, ann.id]);

  // Re-sync editor DOM styles when zoom changes while editing
  const prevZoomRef = useRef(zoom);
  useEffect(() => {
    if (isEditing && editorRef.current && prevZoomRef.current !== zoom) {
      const current = domRootToRichText(editorRef.current);
      const saved = getSelectionOffsetsInRoot(editorRef.current) ?? selectionRef.current;
      populateEditorDom(editorRef.current, current, ann.style, zoom);
      restoreSelectionOffsetsInRoot(editorRef.current, saved.start, saved.end);
    }
    prevZoomRef.current = zoom;
  }, [zoom, isEditing, ann.style]);

  // Measure overflow in Fixed Size mode and keep Auto Height responsive
  useLayoutEffect(() => {
    const checkOverflow = () => {
      if (resizeMode !== 'fixed') {
        setIsOverflowing(false);
        return;
      }
      const el = isEditing ? editorRef.current : contentRef.current;
      if (!el || !outerRef.current) return;
      const overflowing = el.scrollHeight > outerRef.current.clientHeight + 2;
      setIsOverflowing(overflowing);
    };
    checkOverflow();
  }, [resizeMode, box.width, box.height, richDoc, ann.style, zoom, isEditing, selectionTick]);

  // Track live DOM selection inside contentEditable
  useEffect(() => {
    if (!isEditing) return;
    const onSelectionChange = () => {
      if (!editorRef.current) return;
      const offsets = getSelectionOffsetsInRoot(editorRef.current);
      if (offsets) {
        selectionRef.current = offsets;
        setSelectionTick((t) => t + 1);
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [isEditing]);

  const getMeasuredAnnotation = useCallback((): Annotation => {
    const pageEl = pageContainerRef.current;
    const boxEl = outerRef.current;
    if (!pageEl || !boxEl || !ann.rect) return ann;
    const pRect = pageEl.getBoundingClientRect();
    const tRect = boxEl.getBoundingClientRect();
    if (pRect.width <= 0 || pRect.height <= 0 || tRect.width <= 0 || tRect.height <= 0) {
      return ann;
    }
    const viewRect: Rect = {
      x: (tRect.left - pRect.left) / pRect.width,
      y: (tRect.top - pRect.top) / pRect.height,
      width: tRect.width / pRect.width,
      height: tRect.height / pRect.height,
    };
    return {
      ...ann,
      rect: clampRect(viewRectToPageRect(viewRect, rotation)),
    };
  }, [ann, pageContainerRef, rotation]);

  const commitEditsAndClose = useCallback(() => {
    if (!editorRef.current) {
      onFinishEdit();
      return;
    }
    const finalDoc = domRootToRichText(editorRef.current);
    const plain = richTextToPlainText(finalDoc).trim();
    if (!plain && !ann.text) {
      onDelete();
      onFinishEdit();
      return;
    }
    const measured = getMeasuredAnnotation();
    onUpdate(
      {
        ...measured,
        text: richTextToPlainText(finalDoc),
        richText: finalDoc,
        updatedAt: new Date().toISOString(),
      },
      true
    );
    onFinishEdit();
  }, [ann.text, getMeasuredAnnotation, onDelete, onFinishEdit, onUpdate]);

  // Expose commit callback when clicking outside (handled via custom event from PdfPageView or unmount)
  const commitRef = useRef(commitEditsAndClose);
  commitRef.current = commitEditsAndClose;

  useEffect(() => {
    if (!isEditing) return;
    const handleCommitEvent = () => commitRef.current();
    window.addEventListener('margin-commit-rich-text', handleCommitEvent);
    return () => window.removeEventListener('margin-commit-rich-text', handleCommitEvent);
  }, [isEditing]);

  // Helper to mutate rich text document cleanly (works both while editing selected range AND on whole box)
  const mutateFormatting = useCallback(
    (
      transform: (doc: RichTextDocument, start: number, end: number, applyAll: boolean) => RichTextDocument,
      stylePatch?: Partial<MarkStyle>,
      typoPatch?: Partial<typeof DEFAULT_TYPOGRAPHY>
    ) => {
      if (isEditing && editorRef.current) {
        const currentDoc = domRootToRichText(editorRef.current);
        const liveOffsets = getSelectionOffsetsInRoot(editorRef.current) ?? selectionRef.current;
        const hasRange = liveOffsets.end > liveOffsets.start;

        editHistoryRef.current.past.push(currentDoc);
        if (editHistoryRef.current.past.length > 50) editHistoryRef.current.past.shift();
        editHistoryRef.current.future = [];

        const nextDoc = transform(currentDoc, liveOffsets.start, liveOffsets.end, !hasRange);
        liveDocRef.current = nextDoc;

        const nextStyle: MarkStyle = {
          ...ann.style,
          ...(hasRange ? {} : stylePatch),
          typography: {
            ...typo,
            ...(hasRange ? {} : typoPatch),
            backgroundOpacity: 0,
            borderOpacity: 0,
          },
        };

        populateEditorDom(editorRef.current, nextDoc, nextStyle, zoom);
        editorRef.current.focus();
        restoreSelectionOffsetsInRoot(editorRef.current, liveOffsets.start, liveOffsets.end);
        selectionRef.current = liveOffsets;
        setSelectionTick((t) => t + 1);

        onUpdate(
          {
            ...ann,
            style: nextStyle,
            text: richTextToPlainText(nextDoc),
            richText: nextDoc,
            updatedAt: new Date().toISOString(),
          },
          true
        );
      } else {
        // Whole text box selected outside editing mode -> apply to all text
        const currentDoc = getAnnotationRichText(ann);
        const totalLen = richTextToPlainText(currentDoc).length;
        const nextDoc = transform(currentDoc, 0, totalLen, true);
        const nextStyle: MarkStyle = {
          ...ann.style,
          ...stylePatch,
          typography: {
            ...typo,
            ...typoPatch,
            backgroundOpacity: 0,
            borderOpacity: 0,
          },
        };
        onUpdate(
          {
            ...ann,
            style: nextStyle,
            text: richTextToPlainText(nextDoc),
            richText: nextDoc,
            updatedAt: new Date().toISOString(),
          },
          true
        );
      }
    },
    [ann, isEditing, onUpdate, typo, zoom]
  );

  // Active selection format state for toolbar indicators
  const activeFormat = useMemo(() => {
    const doc = isEditing ? liveDocRef.current : richDoc;
    const offsets = selectionRef.current;
    return getSelectionFormatState(
      doc,
      offsets.start,
      offsets.end,
      ann.style,
      !isEditing
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ann.style, richDoc, isEditing, selectionTick]);

  // Toolbar action handlers
  const handleToggleBold = useCallback(() => {
    const nextBold = !activeFormat.bold;
    mutateFormatting(
      (doc, s, e, all) =>
        all
          ? applyStyleToAll(doc, { bold: nextBold, weight: nextBold ? 700 : 400 })
          : applyStyleToRange(doc, s, e, { bold: nextBold, weight: nextBold ? 700 : 400 }),
      undefined,
      { weight: nextBold ? 700 : 400 }
    );
  }, [activeFormat.bold, mutateFormatting]);

  const handleToggleItalic = useCallback(() => {
    const nextItalic = !activeFormat.italic;
    mutateFormatting(
      (doc, s, e, all) =>
        all
          ? applyStyleToAll(doc, { italic: nextItalic })
          : applyStyleToRange(doc, s, e, { italic: nextItalic }),
      undefined,
      { italic: nextItalic }
    );
  }, [activeFormat.italic, mutateFormatting]);

  const handleToggleUnderline = useCallback(() => {
    const nextUnderline = !activeFormat.underline;
    mutateFormatting(
      (doc, s, e, all) =>
        all
          ? applyStyleToAll(doc, { underline: nextUnderline })
          : applyStyleToRange(doc, s, e, { underline: nextUnderline }),
      undefined,
      { underline: nextUnderline }
    );
  }, [activeFormat.underline, mutateFormatting]);

  const handleToggleStrikethrough = useCallback(() => {
    const nextStrike = !activeFormat.strikethrough;
    mutateFormatting(
      (doc, s, e, all) =>
        all
          ? applyStyleToAll(doc, { strikethrough: nextStrike })
          : applyStyleToRange(doc, s, e, { strikethrough: nextStrike }),
      undefined,
      { strikethrough: nextStrike }
    );
  }, [activeFormat.strikethrough, mutateFormatting]);

  const handleChangeFontFamily = useCallback(
    (family: FontFamilyOption) => {
      mutateFormatting(
        (doc, s, e, all) =>
          all ? applyStyleToAll(doc, { family }) : applyStyleToRange(doc, s, e, { family }),
        undefined,
        { family }
      );
    },
    [mutateFormatting]
  );

  const handleChangeFontWeight = useCallback(
    (weight: FontWeightOption) => {
      const bold = weight >= 600;
      mutateFormatting(
        (doc, s, e, all) =>
          all
            ? applyStyleToAll(doc, { weight, bold })
            : applyStyleToRange(doc, s, e, { weight, bold }),
        undefined,
        { weight }
      );
    },
    [mutateFormatting]
  );

  const handleChangeFontSize = useCallback(
    (size: number) => {
      const clamped = Math.max(8, Math.min(96, Math.round(size)));
      mutateFormatting(
        (doc, s, e, all) =>
          all
            ? applyStyleToAll(doc, { size: clamped })
            : applyStyleToRange(doc, s, e, { size: clamped }),
        undefined,
        { size: clamped }
      );
    },
    [mutateFormatting]
  );

  const handleChangeColor = useCallback(
    (color: string) => {
      mutateFormatting(
        (doc, s, e, all) =>
          all ? applyStyleToAll(doc, { color }) : applyStyleToRange(doc, s, e, { color }),
        { color }
      );
    },
    [mutateFormatting]
  );

  const handleChangeOpacity = useCallback(
    (opacity: number) => {
      const clamped = Math.max(10, Math.min(100, Math.round(opacity)));
      mutateFormatting(
        (doc, s, e, all) =>
          all
            ? applyStyleToAll(doc, { opacity: clamped })
            : applyStyleToRange(doc, s, e, { opacity: clamped }),
        { opacity: clamped }
      );
    },
    [mutateFormatting]
  );

  const handleChangeAlignment = useCallback(
    (alignment: TextAlignment) => {
      mutateFormatting(
        (doc, s, e, all) => applyAlignmentToRange(doc, s, e, alignment, all),
        undefined,
        { alignment }
      );
    },
    [mutateFormatting]
  );

  const handleChangeLineHeight = useCallback(
    (nextLineHeight: number) => {
      const clamped = Math.max(1.0, Math.min(2.5, Number(nextLineHeight.toFixed(2))));
      onUpdate(
        {
          ...ann,
          style: {
            ...ann.style,
            typography: {
              ...typo,
              lineHeight: clamped,
              backgroundOpacity: 0,
              borderOpacity: 0,
            },
          },
          updatedAt: new Date().toISOString(),
        },
        true
      );
      if (isEditing && editorRef.current) {
        const blocks = editorRef.current.querySelectorAll<HTMLElement>('[data-rich-block="1"]');
        blocks.forEach((b) => {
          b.style.lineHeight = String(clamped);
        });
      }
    },
    [ann, isEditing, onUpdate, typo]
  );

  const handleChangeLetterSpacing = useCallback(
    (letterSpacing: number) => {
      const clamped = Math.max(-1, Math.min(8, Number(letterSpacing.toFixed(2))));
      mutateFormatting(
        (doc, s, e, all) =>
          all
            ? applyStyleToAll(doc, { letterSpacing: clamped })
            : applyStyleToRange(doc, s, e, { letterSpacing: clamped }),
        undefined,
        { letterSpacing: clamped }
      );
    },
    [mutateFormatting]
  );

  const handleToggleList = useCallback(
    (listType: 'bullet' | 'number') => {
      mutateFormatting((doc, s, e, all) => toggleListTypeInRange(doc, s, e, listType, all));
    },
    [mutateFormatting]
  );

  const handleApplyLink = useCallback(
    (url: string | null) => {
      const safe = url ? sanitizeLinkUrl(url) : undefined;
      mutateFormatting((doc, s, e, all) =>
        all
          ? applyStyleToAll(doc, { link: safe ?? undefined })
          : applyStyleToRange(doc, s, e, { link: safe ?? undefined })
      );
    },
    [mutateFormatting]
  );

  const handleClearFormatting = useCallback(() => {
    mutateFormatting(
      (doc, s, e, all) => clearFormattingInRange(doc, s, e, all),
      { color: '#111827', opacity: 100 },
      {
        family: 'Helvetica',
        size: 16,
        weight: 400,
        italic: false,
        underline: false,
        strikethrough: false,
        alignment: 'left',
        lineHeight: 1.35,
        letterSpacing: 0,
      }
    );
  }, [mutateFormatting]);

  const handleChangeResizeMode = useCallback(
    (nextMode: TextResizeMode) => {
      const measured = getMeasuredAnnotation();
      onUpdate(
        {
          ...measured,
          style: {
            ...measured.style,
            typography: {
              ...typo,
              resizeMode: nextMode,
              backgroundOpacity: 0,
              borderOpacity: 0,
            },
          },
          updatedAt: new Date().toISOString(),
        },
        true
      );
    },
    [getMeasuredAnnotation, onUpdate, typo]
  );

  // Native macOS keyboard shortcuts inside contentEditable
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const meta = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      commitEditsAndClose();
      return;
    }

    if (meta && key === 'enter') {
      e.preventDefault();
      e.stopPropagation();
      commitEditsAndClose();
      return;
    }

    if (meta && key === 'b') {
      e.preventDefault();
      e.stopPropagation();
      handleToggleBold();
      return;
    }

    if (meta && key === 'i') {
      e.preventDefault();
      e.stopPropagation();
      handleToggleItalic();
      return;
    }

    if (meta && key === 'u') {
      e.preventDefault();
      e.stopPropagation();
      handleToggleUnderline();
      return;
    }

    if (meta && key === 'z') {
      const hist = editHistoryRef.current;
      if (e.shiftKey && hist.future.length > 0 && editorRef.current) {
        e.preventDefault();
        e.stopPropagation();
        const nextDoc = hist.future.shift()!;
        hist.past.push(domRootToRichText(editorRef.current));
        liveDocRef.current = nextDoc;
        populateEditorDom(editorRef.current, nextDoc, ann.style, zoom);
        const len = richTextToPlainText(nextDoc).length;
        restoreSelectionOffsetsInRoot(editorRef.current, len, len);
        onUpdate(
          {
            ...ann,
            text: richTextToPlainText(nextDoc),
            richText: nextDoc,
            updatedAt: new Date().toISOString(),
          },
          false
        );
        return;
      }
      if (!e.shiftKey && hist.past.length > 0 && editorRef.current) {
        e.preventDefault();
        e.stopPropagation();
        const prevDoc = hist.past.pop()!;
        hist.future.unshift(domRootToRichText(editorRef.current));
        liveDocRef.current = prevDoc;
        populateEditorDom(editorRef.current, prevDoc, ann.style, zoom);
        const len = richTextToPlainText(prevDoc).length;
        restoreSelectionOffsetsInRoot(editorRef.current, len, len);
        onUpdate(
          {
            ...ann,
            text: richTextToPlainText(prevDoc),
            richText: prevDoc,
            updatedAt: new Date().toISOString(),
          },
          false
        );
        return;
      }
    }
  };

  // Safe paste handler: strips arbitrary HTML/scripts and inserts clean plain text preserving line breaks
  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const plain = e.clipboardData.getData('text/plain');
    if (!plain) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();

    const lines = plain.replace(/\r\n/g, '\n').split('\n');
    const frag = document.createDocumentFragment();
    lines.forEach((line, idx) => {
      if (idx > 0) frag.appendChild(document.createElement('br'));
      if (line) frag.appendChild(document.createTextNode(line));
    });
    const lastNode = frag.lastChild;
    range.insertNode(frag);
    if (lastNode) {
      range.setStartAfter(lastNode);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    if (editorRef.current) {
      const nextDoc = domRootToRichText(editorRef.current);
      liveDocRef.current = nextDoc;
      setSelectionTick((t) => t + 1);
    }
  };

  const handleEditorInput = () => {
    if (!editorRef.current) return;
    const nextDoc = domRootToRichText(editorRef.current);
    liveDocRef.current = nextDoc;
    const offsets = getSelectionOffsetsInRoot(editorRef.current);
    if (offsets) selectionRef.current = offsets;
    setSelectionTick((t) => t + 1);
  };

  const showHandles = isSelected && !isEditing && canInteract;
  const showToolbar = (isSelected || isEditing) && canInteract;

  // Compute floating toolbar position cleanly above or below text box
  const toolbarWidth = Math.min(444, Math.max(300, viewportSize.width - 16));
  const toolbarLeft = Math.max(
    8,
    Math.min(viewportSize.width - toolbarWidth - 8, box.x)
  );
  const measuredHeight = outerRef.current?.offsetHeight ?? Math.max(box.height, (typo.size || 16) * zoom * 1.4);
  const toolbarTop =
    box.y > 98 ? box.y - 88 : box.y + measuredHeight + 18;

  // Container sizing CSS per Figma mode — NEVER uses transform: scale()!
  const containerSizeStyle: React.CSSProperties =
    resizeMode === 'autoWidth'
      ? {
          width: 'max-content',
          minWidth: `${Math.max(40, (typo.size || 16) * zoom * 1.5)}px`,
          maxWidth: `${Math.max(80, viewportSize.width - box.x - 8)}px`,
        }
      : resizeMode === 'fixed'
      ? {
          width: box.width,
          height: box.height,
        }
      : {
          // autoHeight (default): width fixed to box.width, height automatically adjusts to wrapped content
          width: box.width,
          minHeight: `${(typo.size || 16) * zoom * lineHeight}px`,
        };

  // Render structured rich text safely with React JSX (zero innerHTML!)
  const renderRichContent = () => {
    const paragraphs = richDoc.paragraphs;
    const isEmpty =
      paragraphs.length === 1 &&
      paragraphs[0].runs.every((r) => !r.text);

    if (isEmpty) {
      return (
        <div
          style={{
            color: ann.style.color,
            fontSize: `${(typo.size || 16) * zoom}px`,
            fontFamily: fontFamilyToCss(typo.family),
            lineHeight,
            textAlign: typo.alignment ?? 'left',
          }}
          className="italic opacity-45"
        >
          Double-click to edit
        </div>
      );
    }

    const elements: React.ReactNode[] = [];
    let idx = 0;

    const renderRuns = (p: RichParagraph, pKey: string) => {
      const hasContent = p.runs.some((r) => r.text.length > 0);
      if (!hasContent) return <br />;
      return p.runs.map((run, rIdx) => {
        const eff = resolveRunEffectiveStyle(run.style, ann.style);
        const decs: string[] = [];
        if (eff.underline || eff.link) decs.push('underline');
        if (eff.strikethrough) decs.push('line-through');

        const runCss: React.CSSProperties = {
          fontFamily: fontFamilyToCss(eff.family),
          fontSize: `${eff.size * zoom}px`,
          fontWeight: eff.bold ? 700 : eff.weight,
          fontStyle: eff.italic ? 'italic' : 'normal',
          textDecoration: decs.length > 0 ? decs.join(' ') : 'none',
          color: eff.link && !run.style?.color ? '#2563eb' : eff.color,
          opacity: eff.opacity / 100,
          letterSpacing: `${eff.letterSpacing * zoom}px`,
        };

        if (eff.link) {
          const safeHref = sanitizeLinkUrl(eff.link);
          if (safeHref) {
            return (
              <a
                key={`${pKey}-r-${rIdx}`}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                }}
                style={runCss}
                className="cursor-pointer hover:opacity-80"
              >
                {run.text}
              </a>
            );
          }
        }

        return (
          <span key={`${pKey}-r-${rIdx}`} style={runCss}>
            {run.text}
          </span>
        );
      });
    };

    while (idx < paragraphs.length) {
      const p = paragraphs[idx];
      if (p.listType === 'bullet' || p.listType === 'number') {
        const listType = p.listType;
        const items: React.ReactNode[] = [];
        const listStart = idx;
        while (idx < paragraphs.length && paragraphs[idx].listType === listType) {
          const itemP = paragraphs[idx];
          const align = itemP.alignment ?? typo.alignment ?? 'left';
          items.push(
            <li
              key={`li-${idx}`}
              style={{
                textAlign: align,
                lineHeight,
                color: ann.style.color,
                fontSize: `${(typo.size || 16) * zoom}px`,
              }}
            >
              {renderRuns(itemP, `li-${idx}`)}
            </li>
          );
          idx++;
        }
        const ListTag = listType === 'bullet' ? 'ul' : 'ol';
        elements.push(
          <ListTag
            key={`list-${listStart}`}
            className={listType === 'bullet' ? 'm-0 list-disc pl-5' : 'm-0 list-decimal pl-5'}
          >
            {items}
          </ListTag>
        );
      } else {
        const align = p.alignment ?? typo.alignment ?? 'left';
        elements.push(
          <div
            key={`p-${idx}`}
            style={{
              textAlign: align,
              lineHeight,
              minHeight: `${(typo.size || 16) * zoom * lineHeight}px`,
            }}
          >
            {renderRuns(p, `p-${idx}`)}
          </div>
        );
        idx++;
      }
    }

    return elements;
  };

  return (
    <>
      <div
        ref={outerRef}
        data-testid={`frameless-text-${ann.id}`}
        data-resize-mode={resizeMode}
        style={{
          left: box.x,
          top: box.y,
          ...containerSizeStyle,
          backgroundColor: 'transparent',
          border: 'none',
          outline: isEditing
            ? '1.5px solid rgba(79,70,229,0.75)'
            : showHandles
            ? isOverflowing
              ? '1.5px dashed rgba(225,29,72,0.8)'
              : '1.5px dashed rgba(79,70,229,0.7)'
            : 'none',
          outlineOffset: '3px',
          opacity: isBeingErased ? 0.25 : 1,
        }}
        onPointerDown={(e) => {
          if (!canInteract || isEditing || e.button !== 0) return;
          e.stopPropagation();
          onSelect();
          onStartMove(e, getMeasuredAnnotation());
        }}
        onClick={(e) => {
          if (!canInteract) return;
          e.stopPropagation();
          onSelect();
        }}
        onDoubleClick={(e) => {
          if (!canInteract) return;
          e.stopPropagation();
          onSelect();
          onStartEdit();
        }}
        className={`absolute ${canInteract ? 'pointer-events-auto' : 'pointer-events-none'} ${
          isEditing ? 'cursor-text' : 'cursor-move'
        }`}
      >
        {isEditing ? (
          <div
            key="rich-editor"
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Text content"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={handleEditorKeyDown}
            onPaste={handleEditorPaste}
            onInput={handleEditorInput}
            style={{
              color: ann.style.color,
              fontSize: `${(typo.size || 16) * zoom}px`,
              fontFamily: fontFamilyToCss(typo.family),
              lineHeight,
              textAlign: typo.alignment ?? 'left',
              whiteSpace: resizeMode === 'autoWidth' ? 'pre' : 'pre-wrap',
              wordBreak: resizeMode === 'autoWidth' ? 'normal' : 'break-word',
              height: resizeMode === 'fixed' ? '100%' : undefined,
              overflow: resizeMode === 'fixed' ? 'hidden' : 'visible',
            }}
            className="w-full select-text bg-transparent p-0 focus:outline-none"
          />
        ) : (
          <div
            key="rich-viewer"
            ref={contentRef}
            data-testid={`frameless-text-content-${ann.id}`}
            style={{
              whiteSpace: resizeMode === 'autoWidth' ? 'pre' : 'pre-wrap',
              wordBreak: resizeMode === 'autoWidth' ? 'normal' : 'break-word',
              height: resizeMode === 'fixed' ? '100%' : undefined,
              overflow: resizeMode === 'fixed' ? 'hidden' : 'visible',
            }}
            className="w-full"
          >
            {renderRichContent()}
          </div>
        )}

        {/* Fixed Size Overflow Indicator */}
        {resizeMode === 'fixed' && isOverflowing && (isSelected || isEditing) && (
          <button
            type="button"
            data-testid="text-overflow-indicator"
            title="Text overflows fixed box — click to switch to Auto Height"
            aria-label="Text overflow — switch to Auto Height"
            onClick={(e) => {
              e.stopPropagation();
              handleChangeResizeMode('autoHeight');
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto absolute -bottom-6 right-0 z-50 inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm hover:bg-rose-700"
          >
            <AlertCircle className="h-3 w-3" />
            Overflow · Auto Height
          </button>
        )}

        {/* Figma-style 8-handle container resize controls */}
        {showHandles && (
          <>
            {/* Left & Right horizontal reflow handles */}
            {(['w', 'e'] as const).map((side) => (
              <button
                key={side}
                type="button"
                title={
                  side === 'w'
                    ? 'Drag left side to adjust width and reflow text'
                    : 'Drag right side to adjust width and reflow text'
                }
                aria-label={side === 'w' ? 'Resize text left side' : 'Resize text right side'}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onStartResize(e, side, getMeasuredAnnotation());
                }}
                className={`absolute top-1/2 h-5 w-2.5 -translate-y-1/2 cursor-ew-resize rounded-sm border-2 border-indigo-600 bg-white shadow-sm transition-transform hover:scale-110 ${
                  side === 'w' ? '-left-3' : '-right-3'
                }`}
              />
            ))}

            {/* Top & Bottom vertical container handles */}
            {(['n', 's'] as const).map((side) => (
              <button
                key={side}
                type="button"
                title={
                  side === 'n'
                    ? 'Drag top side to resize height (Fixed Size)'
                    : 'Drag bottom side to resize height (Fixed Size)'
                }
                aria-label={side === 'n' ? 'Resize text top side' : 'Resize text bottom side'}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onStartResize(e, side, getMeasuredAnnotation());
                }}
                className={`absolute left-1/2 h-2.5 w-5 -translate-x-1/2 cursor-ns-resize rounded-sm border-2 border-indigo-600 bg-white shadow-sm transition-transform hover:scale-110 ${
                  side === 'n' ? '-top-3' : '-bottom-3'
                }`}
              />
            ))}

            {/* 4 Corner handles (resize container without scaling text) */}
            {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
              <button
                key={corner}
                type="button"
                title="Drag corner to resize text container"
                aria-label={`Resize text ${corner}`}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onStartResize(e, corner, getMeasuredAnnotation());
                }}
                className={`absolute h-2.5 w-2.5 rounded-full border-2 border-indigo-600 bg-white shadow-sm transition-transform hover:scale-110 ${
                  corner === 'nw'
                    ? '-left-2.5 -top-2.5 cursor-nwse-resize'
                    : corner === 'ne'
                    ? '-right-2.5 -top-2.5 cursor-nesw-resize'
                    : corner === 'sw'
                    ? '-bottom-2.5 -left-2.5 cursor-nesw-resize'
                    : '-bottom-2.5 -right-2.5 cursor-nwse-resize'
                }`}
              />
            ))}
          </>
        )}
      </div>

      {/* Apple/Figma-style floating formatting toolbar (visible only when selected or editing) */}
      {showToolbar && (
        <RichTextToolbar
          format={activeFormat}
          resizeMode={resizeMode}
          isEditing={isEditing}
          style={{ left: toolbarLeft, top: toolbarTop }}
          onChangeFontFamily={handleChangeFontFamily}
          onChangeFontWeight={handleChangeFontWeight}
          onChangeFontSize={handleChangeFontSize}
          onToggleBold={handleToggleBold}
          onToggleItalic={handleToggleItalic}
          onToggleUnderline={handleToggleUnderline}
          onToggleStrikethrough={handleToggleStrikethrough}
          onChangeColor={handleChangeColor}
          onChangeOpacity={handleChangeOpacity}
          onChangeAlignment={handleChangeAlignment}
          onChangeLineHeight={handleChangeLineHeight}
          onChangeLetterSpacing={handleChangeLetterSpacing}
          onToggleList={handleToggleList}
          onApplyLink={handleApplyLink}
          onClearFormatting={handleClearFormatting}
          onChangeResizeMode={handleChangeResizeMode}
          onStartEdit={onStartEdit}
          onDoneEdit={commitEditsAndClose}
          onDelete={onDelete}
        />
      )}
    </>
  );
};
