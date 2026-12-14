import {
  DEFAULT_TYPOGRAPHY,
  type FontFamilyOption,
  type FontWeightOption,
  type MarkStyle,
  type RichListType,
  type RichParagraph,
  type RichRun,
  type RichRunStyle,
  type RichTextDocument,
  type TextAlignment,
} from '../types/margin';

/**
 * Validates and normalizes hyperlink URLs.
 * Only permits safe http:, https:, and mailto: schemes (blocks javascript:, data:, vbscript:, etc.).
 */
export function sanitizeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Reject control characters or whitespace inside scheme
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    // Allow bare email addresses or domain names
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
      candidate = `mailto:${candidate}`;
    } else if (/^[^\s/$.?#].[^\s]*$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function plainTextToRichText(text: string): RichTextDocument {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  return {
    paragraphs: lines.map((line) => ({
      listType: 'none',
      runs: [{ text: line }],
    })),
  };
}

export function getAnnotationRichText(ann: {
  text: string;
  richText?: RichTextDocument;
}): RichTextDocument {
  if (ann.richText && ann.richText.paragraphs.length > 0) {
    return normalizeRichText(ann.richText);
  }
  return plainTextToRichText(ann.text || '');
}

export function richTextToPlainText(doc: RichTextDocument): string {
  return doc.paragraphs
    .map((p) => p.runs.map((r) => r.text).join(''))
    .join('\n');
}

export function getRichTextLength(doc: RichTextDocument): number {
  return richTextToPlainText(doc).length;
}

function cleanStyle(style?: RichRunStyle): RichRunStyle | undefined {
  if (!style) return undefined;
  const out: RichRunStyle = {};
  if (style.family !== undefined) out.family = style.family;
  if (style.size !== undefined) out.size = Math.max(8, Math.min(96, Math.round(style.size)));
  if (style.weight !== undefined) out.weight = style.weight;
  if (style.bold !== undefined) out.bold = style.bold;
  if (style.italic !== undefined) out.italic = style.italic;
  if (style.underline !== undefined) out.underline = style.underline;
  if (style.strikethrough !== undefined) out.strikethrough = style.strikethrough;
  if (style.color !== undefined) out.color = style.color;
  if (style.opacity !== undefined) out.opacity = Math.max(5, Math.min(100, Math.round(style.opacity)));
  if (style.letterSpacing !== undefined) {
    out.letterSpacing = Math.max(-2, Math.min(12, Number(style.letterSpacing.toFixed(2))));
  }
  if (style.link !== undefined) {
    const safe = sanitizeLinkUrl(style.link);
    if (safe) out.link = safe;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function stylesEqual(a?: RichRunStyle, b?: RichRunStyle): boolean {
  const ca = cleanStyle(a);
  const cb = cleanStyle(b);
  if (!ca && !cb) return true;
  if (!ca || !cb) return false;
  const keysA = Object.keys(ca) as (keyof RichRunStyle)[];
  const keysB = Object.keys(cb) as (keyof RichRunStyle)[];
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => ca[k] === cb[k]);
}

export function normalizeRichText(doc: RichTextDocument): RichTextDocument {
  if (!doc.paragraphs || doc.paragraphs.length === 0) {
    return { paragraphs: [{ listType: 'none', runs: [{ text: '' }] }] };
  }
  const paragraphs: RichParagraph[] = doc.paragraphs.map((p) => {
    const merged: RichRun[] = [];
    for (const run of p.runs) {
      if (!run.text) continue;
      const st = cleanStyle(run.style);
      const prev = merged[merged.length - 1];
      if (prev && stylesEqual(prev.style, st)) {
        prev.text += run.text;
      } else {
        merged.push(st ? { text: run.text, style: st } : { text: run.text });
      }
    }
    if (merged.length === 0) {
      merged.push({ text: '' });
    }
    return {
      listType: p.listType ?? 'none',
      alignment: p.alignment,
      runs: merged,
    };
  });
  return { paragraphs };
}

function mergeRunStyle(
  existing: RichRunStyle | undefined,
  patch: Partial<RichRunStyle>
): RichRunStyle | undefined {
  const next: RichRunStyle = { ...(existing ?? {}) };
  for (const [k, v] of Object.entries(patch) as [keyof RichRunStyle, unknown][]) {
    if (v === undefined) {
      delete next[k];
    } else {
      (next as Record<string, unknown>)[k] = v;
    }
  }
  return cleanStyle(next);
}

/**
 * Applies a partial RichRunStyle patch to the exact character range [start, end)
 * across paragraphs (counting each paragraph boundary '\n' as 1 character).
 * Splits runs cleanly so only the selected characters/words are modified.
 */
export function applyStyleToRange(
  doc: RichTextDocument,
  startOffset: number,
  endOffset: number,
  patch: Partial<RichRunStyle>
): RichTextDocument {
  const start = Math.max(0, Math.min(startOffset, endOffset));
  const end = Math.max(start, Math.max(startOffset, endOffset));
  if (start === end) return normalizeRichText(doc);

  let cursor = 0;
  const paragraphs: RichParagraph[] = doc.paragraphs.map((p, pIdx) => {
    const nextRuns: RichRun[] = [];
    for (const run of p.runs) {
      const runStart = cursor;
      const runEnd = cursor + run.text.length;
      cursor = runEnd;

      if (runEnd <= start || runStart >= end) {
        nextRuns.push({ ...run, style: run.style ? { ...run.style } : undefined });
        continue;
      }

      const localStart = Math.max(0, start - runStart);
      const localEnd = Math.min(run.text.length, end - runStart);

      if (localStart > 0) {
        nextRuns.push({
          text: run.text.slice(0, localStart),
          style: run.style ? { ...run.style } : undefined,
        });
      }

      const middleText = run.text.slice(localStart, localEnd);
      if (middleText.length > 0) {
        const mergedStyle = mergeRunStyle(run.style, patch);
        nextRuns.push(mergedStyle ? { text: middleText, style: mergedStyle } : { text: middleText });
      }

      if (localEnd < run.text.length) {
        nextRuns.push({
          text: run.text.slice(localEnd),
          style: run.style ? { ...run.style } : undefined,
        });
      }
    }

    if (pIdx < doc.paragraphs.length - 1) {
      cursor += 1; // '\n' separator
    }

    return {
      ...p,
      runs: nextRuns.length > 0 ? nextRuns : [{ text: '' }],
    };
  });

  return normalizeRichText({ paragraphs });
}

/**
 * Applies a RichRunStyle patch to every run in the document (used when the whole text box is selected).
 */
export function applyStyleToAll(
  doc: RichTextDocument,
  patch: Partial<RichRunStyle>
): RichTextDocument {
  const paragraphs: RichParagraph[] = doc.paragraphs.map((p) => ({
    ...p,
    runs: p.runs.map((run) => {
      const merged = mergeRunStyle(run.style, patch);
      return merged ? { text: run.text, style: merged } : { text: run.text };
    }),
  }));
  return normalizeRichText({ paragraphs });
}

/**
 * Applies paragraph alignment to all paragraphs overlapping [start, end] (or all paragraphs if full).
 */
export function applyAlignmentToRange(
  doc: RichTextDocument,
  startOffset: number,
  endOffset: number,
  alignment: TextAlignment,
  applyAll = false
): RichTextDocument {
  const start = Math.max(0, Math.min(startOffset, endOffset));
  const end = Math.max(start, Math.max(startOffset, endOffset));

  let cursor = 0;
  const paragraphs = doc.paragraphs.map((p, pIdx) => {
    const pLen = p.runs.reduce((sum, r) => sum + r.text.length, 0);
    const pStart = cursor;
    const pEnd = cursor + pLen;
    cursor = pEnd + (pIdx < doc.paragraphs.length - 1 ? 1 : 0);

    const overlaps = applyAll || (pEnd >= start && pStart <= end);
    return overlaps ? { ...p, alignment } : p;
  });

  return normalizeRichText({ paragraphs });
}

/**
 * Toggles bullet or numbered list on all paragraphs overlapping [start, end] (or all paragraphs if applyAll).
 */
export function toggleListTypeInRange(
  doc: RichTextDocument,
  startOffset: number,
  endOffset: number,
  targetList: 'bullet' | 'number',
  applyAll = false
): RichTextDocument {
  const start = Math.max(0, Math.min(startOffset, endOffset));
  const end = Math.max(start, Math.max(startOffset, endOffset));

  let cursor = 0;
  const indices: number[] = [];
  doc.paragraphs.forEach((p, pIdx) => {
    const pLen = p.runs.reduce((sum, r) => sum + r.text.length, 0);
    const pStart = cursor;
    const pEnd = cursor + pLen;
    cursor = pEnd + (pIdx < doc.paragraphs.length - 1 ? 1 : 0);
    if (applyAll || (pEnd >= start && pStart <= end)) {
      indices.push(pIdx);
    }
  });

  if (indices.length === 0) return doc;
  const allAlreadyTarget = indices.every((i) => doc.paragraphs[i].listType === targetList);
  const nextType: RichListType = allAlreadyTarget ? 'none' : targetList;

  const paragraphs = doc.paragraphs.map((p, idx) =>
    indices.includes(idx) ? { ...p, listType: nextType } : p
  );
  return normalizeRichText({ paragraphs });
}

/**
 * Clears inline formatting (and links/lists) in [start, end) or across the entire document.
 */
export function clearFormattingInRange(
  doc: RichTextDocument,
  startOffset: number,
  endOffset: number,
  applyAll = false
): RichTextDocument {
  if (applyAll || startOffset === endOffset) {
    return normalizeRichText({
      paragraphs: doc.paragraphs.map((p) => ({
        listType: 'none',
        runs: [{ text: p.runs.map((r) => r.text).join('') }],
      })),
    });
  }

  const start = Math.max(0, Math.min(startOffset, endOffset));
  const end = Math.max(start, Math.max(startOffset, endOffset));
  let cursor = 0;

  const paragraphs: RichParagraph[] = doc.paragraphs.map((p, pIdx) => {
    const pLen = p.runs.reduce((sum, r) => sum + r.text.length, 0);
    const pStart = cursor;
    const pEnd = cursor + pLen;
    const nextRuns: RichRun[] = [];

    for (const run of p.runs) {
      const rStart = cursor;
      const rEnd = cursor + run.text.length;
      cursor = rEnd;
      if (rEnd <= start || rStart >= end) {
        nextRuns.push({ ...run, style: run.style ? { ...run.style } : undefined });
      } else {
        const localStart = Math.max(0, start - rStart);
        const localEnd = Math.min(run.text.length, end - rStart);
        if (localStart > 0) {
          nextRuns.push({
            text: run.text.slice(0, localStart),
            style: run.style ? { ...run.style } : undefined,
          });
        }
        const mid = run.text.slice(localStart, localEnd);
        if (mid) nextRuns.push({ text: mid });
        if (localEnd < run.text.length) {
          nextRuns.push({
            text: run.text.slice(localEnd),
            style: run.style ? { ...run.style } : undefined,
          });
        }
      }
    }

    if (pIdx < doc.paragraphs.length - 1) cursor += 1;

    const fullParaSelected = start <= pStart && end >= pEnd;
    return {
      listType: fullParaSelected ? 'none' : p.listType,
      alignment: fullParaSelected ? undefined : p.alignment,
      runs: nextRuns.length > 0 ? nextRuns : [{ text: '' }],
    };
  });

  return normalizeRichText({ paragraphs });
}

export interface SelectionFormatState {
  family: FontFamilyOption;
  size: number;
  weight: FontWeightOption;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  color: string;
  opacity: number;
  alignment: TextAlignment;
  lineHeight: number;
  letterSpacing: number;
  listType: RichListType;
  link: string;
}

export function resolveRunEffectiveStyle(
  runStyle: RichRunStyle | undefined,
  baseStyle: MarkStyle
): {
  family: FontFamilyOption;
  size: number;
  weight: FontWeightOption;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  color: string;
  opacity: number;
  letterSpacing: number;
  link: string;
} {
  const typo = baseStyle.typography ?? DEFAULT_TYPOGRAPHY;
  const baseWeight = typo.weight ?? 400;
  const weight: FontWeightOption =
    runStyle?.bold === true
      ? 700
      : runStyle?.bold === false
      ? (runStyle.weight && runStyle.weight < 600 ? runStyle.weight : 400)
      : runStyle?.weight ?? baseWeight;

  const bold = runStyle?.bold !== undefined ? runStyle.bold : weight >= 600;
  return {
    family: runStyle?.family ?? typo.family ?? 'Helvetica',
    size: runStyle?.size ?? typo.size ?? 16,
    weight,
    bold,
    italic: runStyle?.italic ?? typo.italic ?? false,
    underline: runStyle?.underline ?? typo.underline ?? false,
    strikethrough: runStyle?.strikethrough ?? typo.strikethrough ?? false,
    color: runStyle?.color ?? baseStyle.color ?? '#111827',
    opacity: runStyle?.opacity ?? baseStyle.opacity ?? 100,
    letterSpacing: runStyle?.letterSpacing ?? typo.letterSpacing ?? 0,
    link: runStyle?.link ?? '',
  };
}

export function getSelectionFormatState(
  doc: RichTextDocument,
  startOffset: number,
  endOffset: number,
  baseStyle: MarkStyle,
  wholeBox = false
): SelectionFormatState {
  const typo = baseStyle.typography ?? DEFAULT_TYPOGRAPHY;
  const start = Math.max(0, Math.min(startOffset, endOffset));
  const end = Math.max(start, Math.max(startOffset, endOffset));

  const coveredRuns: ReturnType<typeof resolveRunEffectiveStyle>[] = [];
  const coveredParagraphs: RichParagraph[] = [];

  let cursor = 0;
  doc.paragraphs.forEach((p, pIdx) => {
    const pLen = p.runs.reduce((sum, r) => sum + r.text.length, 0);
    const pStart = cursor;
    const pEnd = cursor + pLen;
    if (wholeBox || (pEnd >= start && pStart <= end)) {
      coveredParagraphs.push(p);
    }

    for (const run of p.runs) {
      const rStart = cursor;
      const rEnd = cursor + run.text.length;
      cursor = rEnd;
      if (wholeBox) {
        if (run.text.length > 0) coveredRuns.push(resolveRunEffectiveStyle(run.style, baseStyle));
      } else if (start === end) {
        if (start >= rStart && start <= rEnd && (run.text.length > 0 || p.runs.length === 1)) {
          coveredRuns.push(resolveRunEffectiveStyle(run.style, baseStyle));
        }
      } else if (rEnd > start && rStart < end) {
        coveredRuns.push(resolveRunEffectiveStyle(run.style, baseStyle));
      }
    }
    if (pIdx < doc.paragraphs.length - 1) cursor += 1;
  });

  const fallback = resolveRunEffectiveStyle(undefined, baseStyle);
  const first = coveredRuns[0] ?? fallback;
  const firstPara = coveredParagraphs[0];

  const allBold = coveredRuns.length > 0 && coveredRuns.every((r) => r.bold);
  const allItalic = coveredRuns.length > 0 && coveredRuns.every((r) => r.italic);
  const allUnderline = coveredRuns.length > 0 && coveredRuns.every((r) => r.underline);
  const allStrike = coveredRuns.length > 0 && coveredRuns.every((r) => r.strikethrough);
  const listType: RichListType =
    coveredParagraphs.length > 0 &&
    coveredParagraphs.every((p) => p.listType === firstPara?.listType)
      ? firstPara?.listType ?? 'none'
      : 'none';

  return {
    family: first.family,
    size: first.size,
    weight: first.weight,
    bold: allBold,
    italic: allItalic,
    underline: allUnderline,
    strikethrough: allStrike,
    color: first.color,
    opacity: first.opacity,
    alignment: firstPara?.alignment ?? typo.alignment ?? 'left',
    lineHeight: typo.lineHeight ?? 1.35,
    letterSpacing: first.letterSpacing,
    listType,
    link: first.link,
  };
}

/**
 * Reconciles user edits to plain text inside a contentEditable paragraph while preserving
 * existing inline run styles as much as possible, or extracts structured runs from safe DOM nodes.
 */
export function fontFamilyToCss(family?: FontFamilyOption): string {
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

/**
 * Reads structured RichTextDocument cleanly from our controlled contentEditable root DOM element.
 * Uses only data attributes / explicit formatting tags (never trusts arbitrary HTML).
 */
export function domRootToRichText(root: HTMLElement): RichTextDocument {
  const paragraphs: RichParagraph[] = [];

  const extractRunsFromNode = (
    node: Node,
    inherited: RichRunStyle,
    out: RichRun[]
  ) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\u200B/g, '');
      if (text.length > 0) {
        const st = cleanStyle(inherited);
        out.push(st ? { text, style: st } : { text });
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return;

    const next: RichRunStyle = { ...inherited };
    if (tag === 'b' || tag === 'strong') {
      next.bold = true;
      next.weight = 700;
    }
    if (tag === 'i' || tag === 'em') {
      next.italic = true;
    }
    if (tag === 'u') {
      next.underline = true;
    }
    if (tag === 's' || tag === 'strike' || tag === 'del') {
      next.strikethrough = true;
    }
    if (tag === 'a') {
      const href = el.getAttribute('data-link') ?? el.getAttribute('href') ?? '';
      const safe = sanitizeLinkUrl(href);
      if (safe) next.link = safe;
    }

    // Read explicit Margin rich-run data attributes
    const dFamily = el.getAttribute('data-font-family') as FontFamilyOption | null;
    if (dFamily) next.family = dFamily;
    const dSize = el.getAttribute('data-font-size');
    if (dSize && Number.isFinite(Number(dSize))) next.size = Number(dSize);
    const dWeight = el.getAttribute('data-font-weight');
    if (dWeight && Number.isFinite(Number(dWeight))) {
      next.weight = Number(dWeight) as FontWeightOption;
    }
    if (el.getAttribute('data-bold') === '1') next.bold = true;
    if (el.getAttribute('data-bold') === '0') next.bold = false;
    if (el.getAttribute('data-italic') === '1') next.italic = true;
    if (el.getAttribute('data-italic') === '0') next.italic = false;
    if (el.getAttribute('data-underline') === '1') next.underline = true;
    if (el.getAttribute('data-underline') === '0') next.underline = false;
    if (el.getAttribute('data-strike') === '1') next.strikethrough = true;
    if (el.getAttribute('data-strike') === '0') next.strikethrough = false;
    const dColor = el.getAttribute('data-color');
    if (dColor) next.color = dColor;
    const dOpacity = el.getAttribute('data-opacity');
    if (dOpacity && Number.isFinite(Number(dOpacity))) next.opacity = Number(dOpacity);
    const dLetterSpacing = el.getAttribute('data-letter-spacing');
    if (dLetterSpacing && Number.isFinite(Number(dLetterSpacing))) {
      next.letterSpacing = Number(dLetterSpacing);
    }

    for (const child of Array.from(el.childNodes)) {
      extractRunsFromNode(child, next, out);
    }
  };

  const pushBlock = (el: HTMLElement, listType: RichListType) => {
    const runs: RichRun[] = [];
    const alignAttr = el.getAttribute('data-align') as TextAlignment | null;
    extractRunsFromNode(el, {}, runs);
    paragraphs.push({
      listType,
      alignment: alignAttr ?? undefined,
      runs: runs.length > 0 ? runs : [{ text: '' }],
    });
  };

  // Walk top-level children of root
  const looseRuns: RichRun[] = [];
  const flushLoose = () => {
    if (looseRuns.length > 0) {
      paragraphs.push({ listType: 'none', runs: [...looseRuns] });
      looseRuns.length = 0;
    }
  };

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent ?? '').replace(/\u200B/g, '');
      if (txt) looseRuns.push({ text: txt });
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'ul' || tag === 'ol') {
      flushLoose();
      const lType: RichListType = tag === 'ul' ? 'bullet' : 'number';
      for (const li of Array.from(el.children)) {
        if (li.tagName.toLowerCase() === 'li') {
          pushBlock(li as HTMLElement, lType);
        }
      }
    } else if (tag === 'div' || tag === 'p' || tag === 'li') {
      flushLoose();
      const explicitList = (el.getAttribute('data-list-type') as RichListType | null) ?? 'none';
      pushBlock(el, explicitList);
    } else if (tag === 'br') {
      flushLoose();
      paragraphs.push({ listType: 'none', runs: [{ text: '' }] });
    } else {
      extractRunsFromNode(el, {}, looseRuns);
    }
  }
  flushLoose();

  return normalizeRichText({ paragraphs });
}
