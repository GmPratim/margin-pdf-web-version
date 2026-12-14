export type MarkTool =
  | 'highlight'
  | 'underline'
  | 'strike'
  | 'wave'
  | 'insert'
  | 'replace'
  | 'pen'
  | 'marker'
  | 'eraser'
  | 'textBox'
  | 'note'
  | 'callout';

export type ViewLayout = 'single' | 'continuous' | 'spread';

export type InteractionMode = 'select' | 'pan' | 'move';

export type FontFamilyOption =
  | 'Helvetica'
  | 'Georgia'
  | 'Times'
  | 'Courier'
  | 'Plus Jakarta Sans';

export type TextResizeMode = 'autoWidth' | 'autoHeight' | 'fixed';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

export type FontWeightOption = 300 | 400 | 500 | 600 | 700;

export interface RichRunStyle {
  family?: FontFamilyOption;
  size?: number; // pt (8..96)
  weight?: FontWeightOption;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  color?: string; // hex #RRGGBB
  opacity?: number; // 5..100
  letterSpacing?: number; // pt (-1..10)
  link?: string; // validated http/https/mailto URL
}

export interface RichRun {
  text: string;
  style?: RichRunStyle;
}

export type RichListType = 'none' | 'bullet' | 'number';

export interface RichParagraph {
  listType: RichListType;
  alignment?: TextAlignment;
  runs: RichRun[];
}

export interface RichTextDocument {
  paragraphs: RichParagraph[];
}

export interface Typography {
  family: FontFamilyOption;
  size: number; // pt (8..96)
  weight?: FontWeightOption;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  alignment: TextAlignment;
  lineHeight?: number; // multiplier (1.0..2.5, default 1.35)
  letterSpacing?: number; // pt (-1..10, default 0)
  resizeMode?: TextResizeMode; // default 'autoHeight'
  fill: string; // hex #RRGGBB
  backgroundOpacity: number; // 0..100
  borderOpacity: number; // 0..100
}

export interface MarkStyle {
  color: string; // hex #RRGGBB
  opacity: number; // 0..100
  width: number; // pt
  typography?: Typography;
}

export interface Point {
  x: number; // normalized 0..1 of unrotated page width
  y: number; // normalized 0..1 of unrotated page height (top-down)
}

export interface Rect {
  x: number; // normalized 0..1
  y: number; // normalized 0..1 (top-down)
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface CommentReply {
  id: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface Annotation {
  id: string;
  page: number; // 1-indexed
  tool: Exclude<MarkTool, 'eraser'>;
  style: MarkStyle;
  // Text markup rects (highlight, underline, strike, wave, replace)
  rects?: Rect[];
  // Ink strokes (pen, marker) - array of points in normalized 0..1 coordinates
  points?: Point[];
  // Positioned box or icon (textBox, note, callout box, insert caret)
  rect?: Rect;
  // Callout arrow tip & bend knee in normalized 0..1 coordinates
  tip?: Point;
  knee?: Point;
  // Quoted PDF text (for text markups)
  quote?: string;
  // User comment, note text, box text, or proofreading suggestion
  text: string;
  // Structured rich text document for Text Box annotations (per-span formatting, lists, links)
  richText?: RichTextDocument;
  author: string;
  createdAt: string;
  updatedAt: string;
  replies: CommentReply[];
}

export interface CommentFilter {
  search: string;
  tool: Exclude<MarkTool, 'eraser'> | 'all';
  color: string | 'all';
  page: number | 'all';
  author: string | 'all';
}

export interface OutlineItem {
  id: string;
  title: string;
  depth: number;
  page: number;
}

export interface SearchMatch {
  id: string;
  page: number;
  text: string;
  rect: Rect; // normalized 0..1 in unrotated page space
}

export interface RecentFileRecord {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  annotationCount: number;
  lastOpened: string;
  isSample?: boolean;
}

export interface StoredDocumentState {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  lastOpened: string;
  isSample?: boolean;
  pdfData: ArrayBuffer;
  annotations: Annotation[];
  rotations: Record<number, number>; // page (1-indexed) -> 0|90|180|270
  bookmarks: number[]; // sorted 1-indexed page numbers
}

export interface HistorySnapshot {
  annotations: Annotation[];
  rotations: Record<number, number>;
}

export const MARGIN_PALETTE: string[] = [
  '#ffd333',
  '#ff903b',
  '#ec4558',
  '#29bf85',
  '#3486ef',
  '#9855df',
  '#ff72bb',
  '#344155',
];

export const DEFAULT_TYPOGRAPHY: Typography = {
  family: 'Helvetica',
  size: 16,
  weight: 400,
  italic: false,
  underline: false,
  strikethrough: false,
  alignment: 'left',
  lineHeight: 1.35,
  letterSpacing: 0,
  resizeMode: 'autoHeight',
  fill: '#ffffff',
  backgroundOpacity: 0,
  borderOpacity: 0,
};

export interface ToolMeta {
  id: MarkTool;
  label: string;
  shortcut: string;
  group: 'text' | 'draw' | 'insert';
  hint: string;
  isInk: boolean;
  isBox: boolean;
  isTextMarkup: boolean;
  hasThickness: boolean;
  maxThickness: number;
  initialStyle: MarkStyle;
}

export const TOOL_META: Record<MarkTool, ToolMeta> = {
  highlight: {
    id: 'highlight',
    label: 'Highlight',
    shortcut: 'H',
    group: 'text',
    hint: 'Drag across text to highlight words cleanly.',
    isInk: false,
    isBox: false,
    isTextMarkup: true,
    hasThickness: false,
    maxThickness: 6,
    initialStyle: { color: '#ffd333', opacity: 46, width: 1.5 },
  },
  underline: {
    id: 'underline',
    label: 'Underline',
    shortcut: 'U',
    group: 'text',
    hint: 'Drag across text to underline a passage.',
    isInk: false,
    isBox: false,
    isTextMarkup: true,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: { color: '#29bf85', opacity: 100, width: 1.5 },
  },
  strike: {
    id: 'strike',
    label: 'Strikethrough',
    shortcut: 'S',
    group: 'text',
    hint: 'Drag across text to mark lines for removal.',
    isInk: false,
    isBox: false,
    isTextMarkup: true,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: { color: '#ec4558', opacity: 100, width: 1.5 },
  },
  wave: {
    id: 'wave',
    label: 'Squiggly',
    shortcut: 'Q',
    group: 'text',
    hint: 'Drag across text to flag phrasing with a squiggly wave.',
    isInk: false,
    isBox: false,
    isTextMarkup: true,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: { color: '#3486ef', opacity: 100, width: 1.0 },
  },
  insert: {
    id: 'insert',
    label: 'Insert Text',
    shortcut: 'I',
    group: 'text',
    hint: 'Click the page to place an insertion caret and type suggested text.',
    isInk: false,
    isBox: false,
    isTextMarkup: false,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: { color: '#9855df', opacity: 100, width: 1.5 },
  },
  replace: {
    id: 'replace',
    label: 'Replace Text',
    shortcut: 'R',
    group: 'text',
    hint: 'Drag over words to strike out and attach a proofreading replacement.',
    isInk: false,
    isBox: false,
    isTextMarkup: true,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: { color: '#ec4558', opacity: 100, width: 1.5 },
  },
  pen: {
    id: 'pen',
    label: 'Pen',
    shortcut: 'P',
    group: 'draw',
    hint: 'Drag to draw freehand ink. Hold a steady line to snap straight.',
    isInk: true,
    isBox: false,
    isTextMarkup: false,
    hasThickness: true,
    maxThickness: 20,
    initialStyle: { color: '#276aee', opacity: 100, width: 2 },
  },
  marker: {
    id: 'marker',
    label: 'Marker',
    shortcut: 'M',
    group: 'draw',
    hint: 'Drag over the page to highlight by hand with automatic straightening.',
    isInk: true,
    isBox: false,
    isTextMarkup: false,
    hasThickness: true,
    maxThickness: 48,
    initialStyle: { color: '#ffdb28', opacity: 38, width: 14 },
  },
  eraser: {
    id: 'eraser',
    label: 'Eraser',
    shortcut: 'E',
    group: 'draw',
    hint: 'Click or drag across Margin marks to erase them. Undo restores the whole gesture.',
    isInk: false,
    isBox: false,
    isTextMarkup: false,
    hasThickness: false,
    maxThickness: 6,
    initialStyle: { color: '#344155', opacity: 100, width: 2 },
  },
  textBox: {
    id: 'textBox',
    label: 'Text',
    shortcut: 'T',
    group: 'insert',
    hint: 'Click anywhere on the page to type text. Drag side handles to reflow text width, or double-click to format individual words.',
    isInk: false,
    isBox: true,
    isTextMarkup: false,
    hasThickness: false,
    maxThickness: 6,
    initialStyle: {
      color: '#111827',
      opacity: 100,
      width: 1,
      typography: {
        ...DEFAULT_TYPOGRAPHY,
        size: 16,
        weight: 400,
        lineHeight: 1.35,
        letterSpacing: 0,
        resizeMode: 'autoHeight',
        backgroundOpacity: 0,
        borderOpacity: 0,
      },
    },
  },
  note: {
    id: 'note',
    label: 'Sticky Note',
    shortcut: 'N',
    group: 'insert',
    hint: 'Click the page to pin a sticky note. Double-click any note to edit it.',
    isInk: false,
    isBox: false,
    isTextMarkup: false,
    hasThickness: false,
    maxThickness: 6,
    initialStyle: { color: '#ffd333', opacity: 100, width: 1 },
  },
  callout: {
    id: 'callout',
    label: 'Callout',
    shortcut: 'C',
    group: 'insert',
    hint: 'Drag from the arrow tip to the callout box. Switch to Move (A) to adjust handles.',
    isInk: false,
    isBox: true,
    isTextMarkup: false,
    hasThickness: true,
    maxThickness: 6,
    initialStyle: {
      color: '#276aee',
      opacity: 100,
      width: 1.5,
      typography: {
        ...DEFAULT_TYPOGRAPHY,
        backgroundOpacity: 96,
        borderOpacity: 100,
      },
    },
  },
};

export const TOOL_ORDER: MarkTool[] = [
  'highlight',
  'underline',
  'strike',
  'wave',
  'insert',
  'replace',
  'pen',
  'marker',
  'eraser',
  'textBox',
  'note',
  'callout',
];

export const EMPTY_COMMENT_FILTER: CommentFilter = {
  search: '',
  tool: 'all',
  color: 'all',
  page: 'all',
  author: 'all',
};

export function createInitialToolStyles(): Record<MarkTool, MarkStyle> {
  const result = {} as Record<MarkTool, MarkStyle>;
  for (const key of TOOL_ORDER) {
    const initial = TOOL_META[key].initialStyle;
    result[key] = {
      ...initial,
      typography: initial.typography ? { ...initial.typography } : undefined,
    };
  }
  return result;
}
