import type {
  Annotation,
  CommentFilter,
  HistorySnapshot,
  Point,
  Rect,
} from '../types/margin';

export function normalizeRotation(deg: number): 0 | 90 | 180 | 270 {
  const mod = ((deg % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

/**
 * Converts a normalized visual point (top-left of rotated viewport, 0..1)
 * back to normalized unrotated PDF page space (0..1, top-down).
 */
export function viewPointToPagePoint(p: Point, rotationDeg: number): Point {
  const r = normalizeRotation(rotationDeg);
  switch (r) {
    case 90:
      return { x: p.y, y: 1 - p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: 1 - p.y, y: p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

/**
 * Converts a normalized unrotated PDF page point (0..1, top-down)
 * to normalized visual coordinates on the rotated viewport (0..1, top-down).
 */
export function pagePointToViewPoint(p: Point, rotationDeg: number): Point {
  const r = normalizeRotation(rotationDeg);
  switch (r) {
    case 90:
      return { x: 1 - p.y, y: p.x };
    case 180:
      return { x: 1 - p.x, y: 1 - p.y };
    case 270:
      return { x: p.y, y: 1 - p.x };
    default:
      return { x: p.x, y: p.y };
  }
}

export function pageRectToViewRect(rect: Rect, rotationDeg: number): Rect {
  const corners = [
    pagePointToViewPoint({ x: rect.x, y: rect.y }, rotationDeg),
    pagePointToViewPoint({ x: rect.x + rect.width, y: rect.y }, rotationDeg),
    pagePointToViewPoint({ x: rect.x, y: rect.y + rect.height }, rotationDeg),
    pagePointToViewPoint({ x: rect.x + rect.width, y: rect.y + rect.height }, rotationDeg),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

export function viewRectToPageRect(rect: Rect, rotationDeg: number): Rect {
  const corners = [
    viewPointToPagePoint({ x: rect.x, y: rect.y }, rotationDeg),
    viewPointToPagePoint({ x: rect.x + rect.width, y: rect.y }, rotationDeg),
    viewPointToPagePoint({ x: rect.x, y: rect.y + rect.height }, rotationDeg),
    viewPointToPagePoint({ x: rect.x + rect.width, y: rect.y + rect.height }, rotationDeg),
  ];
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

export function clampRect(rect: Rect): Rect {
  const width = Math.max(0.02, Math.min(1, rect.width));
  const height = Math.max(0.015, Math.min(1, rect.height));
  const x = Math.max(0, Math.min(1 - width, rect.x));
  const y = Math.max(0, Math.min(1 - height, rect.y));
  return { x, y, width, height };
}

export function distancePointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInRect(p: Point, r: Rect, pad = 0): boolean {
  return (
    p.x >= r.x - pad &&
    p.x <= r.x + r.width + pad &&
    p.y >= r.y - pad &&
    p.y <= r.y + r.height + pad
  );
}

/**
 * Computes the default elbow/knee point for a callout leader line from tip to box.
 */
export function computeDefaultCalloutKnee(tip: Point, box: Rect): Point {
  const boxCenterX = box.x + box.width / 2;
  const boxCenterY = box.y + box.height / 2;
  const anchorX = tip.x < boxCenterX ? box.x : box.x + box.width;
  const kneeX = anchorX + (tip.x < boxCenterX ? -0.025 : 0.025);
  return {
    x: Math.max(0.01, Math.min(0.99, kneeX)),
    y: boxCenterY,
  };
}

/**
 * Finds the nearest edge attachment point on a callout box from a knee point.
 */
export function computeCalloutBoxAnchor(knee: Point, box: Rect): Point {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const dx = knee.x - cx;
  const dy = knee.y - cy;
  if (Math.abs(dx) * box.height > Math.abs(dy) * box.width) {
    return {
      x: dx < 0 ? box.x : box.x + box.width,
      y: Math.max(box.y + 0.01, Math.min(box.y + box.height - 0.01, knee.y)),
    };
  }
  return {
    x: Math.max(box.x + 0.01, Math.min(box.x + box.width - 0.01, knee.x)),
    y: dy < 0 ? box.y : box.y + box.height,
  };
}

/**
 * Hit-tests a normalized page point against an annotation.
 */
export function hitTestAnnotation(ann: Annotation, p: Point, tolerance = 0.018): boolean {
  if (ann.points && ann.points.length > 0) {
    const strokeTol = Math.max(tolerance, (ann.style.width / 612) * 0.7);
    if (ann.points.length === 1) {
      return Math.hypot(p.x - ann.points[0].x, p.y - ann.points[0].y) <= strokeTol;
    }
    for (let i = 1; i < ann.points.length; i++) {
      if (distancePointToSegment(p, ann.points[i - 1], ann.points[i]) <= strokeTol) {
        return true;
      }
    }
    return false;
  }

  if (ann.rects && ann.rects.length > 0) {
    for (const r of ann.rects) {
      if (pointInRect(p, r, tolerance * 0.5)) return true;
    }
  }

  if (ann.rect) {
    if (pointInRect(p, ann.rect, ann.tool === 'note' || ann.tool === 'insert' ? 0.014 : 0.008)) {
      return true;
    }
  }

  if (ann.tool === 'callout' && ann.tip && ann.rect) {
    const knee = ann.knee ?? computeDefaultCalloutKnee(ann.tip, ann.rect);
    const anchor = computeCalloutBoxAnchor(knee, ann.rect);
    if (
      distancePointToSegment(p, ann.tip, knee) <= tolerance ||
      distancePointToSegment(p, knee, anchor) <= tolerance
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Translates an annotation by a normalized (dx, dy) delta in page coordinates.
 */
export function translateAnnotation(ann: Annotation, dx: number, dy: number): Annotation {
  const next: Annotation = { ...ann, updatedAt: new Date().toISOString() };
  if (ann.points) {
    next.points = ann.points.map((pt) => ({
      x: Math.max(0, Math.min(1, pt.x + dx)),
      y: Math.max(0, Math.min(1, pt.y + dy)),
    }));
  }
  if (ann.rect) {
    next.rect = clampRect({
      ...ann.rect,
      x: ann.rect.x + dx,
      y: ann.rect.y + dy,
    });
  }
  if (ann.rects) {
    next.rects = ann.rects.map((r) =>
      clampRect({
        ...r,
        x: r.x + dx,
        y: r.y + dy,
      })
    );
  }
  if (ann.tip) {
    next.tip = {
      x: Math.max(0, Math.min(1, ann.tip.x + dx)),
      y: Math.max(0, Math.min(1, ann.tip.y + dy)),
    };
  }
  if (ann.knee) {
    next.knee = {
      x: Math.max(0, Math.min(1, ann.knee.x + dx)),
      y: Math.max(0, Math.min(1, ann.knee.y + dy)),
    };
  }
  return next;
}

export type ResizeHandle = 'n' | 's' | 'w' | 'e' | 'nw' | 'ne' | 'sw' | 'se';

const MIN_TEXTBOX_WIDTH = 0.045;
const MIN_TEXTBOX_HEIGHT = 0.024;

/**
 * Resizes a Text Box (`textBox`) using Figma-style container resizing (never scales/distorts text!)
 * or resizes a Callout box.
 *
 * For `textBox`:
 * - Left (`w`) / Right (`e`): changes ONLY container width from that side (opposite edge anchored).
 *   Text reflows dynamically without changing font size. Automatically switches `autoWidth` -> `autoHeight`.
 * - Top (`n`) / Bottom (`s`): changes ONLY container height from that side (opposite edge anchored)
 *   and switches to `fixed` mode without changing font size.
 * - Corners (`nw`, `ne`, `sw`, `se`): resizes container width & height (opposite corner anchored)
 *   and switches to `fixed` mode without changing font size.
 */
export function resizeAnnotationByHandle(
  originAnn: Annotation,
  handle: ResizeHandle,
  dx: number,
  dy: number
): Annotation {
  if (!originAnn.rect) return originAnn;
  const orig = originAnn.rect;
  const now = new Date().toISOString();

  if (originAnn.tool === 'textBox') {
    const origTypo = originAnn.style.typography ?? {
      family: 'Helvetica' as const,
      size: 16,
      weight: 400 as const,
      alignment: 'left' as const,
      lineHeight: 1.35,
      letterSpacing: 0,
      resizeMode: 'autoHeight' as const,
      fill: '#ffffff',
      backgroundOpacity: 0,
      borderOpacity: 0,
    };

    const currentMode = origTypo.resizeMode ?? 'autoHeight';
    const rightEdge = orig.x + orig.width;
    const bottomEdge = orig.y + orig.height;

    let nextX = orig.x;
    let nextY = orig.y;
    let nextWidth = orig.width;
    let nextHeight = orig.height;
    let nextMode = currentMode;

    // Horizontal edges ('e', 'w') — resize width only, switch autoWidth -> autoHeight
    if (handle === 'e' || handle === 'w') {
      if (handle === 'e') {
        nextWidth = Math.max(MIN_TEXTBOX_WIDTH, Math.min(1 - orig.x, orig.width + dx));
      } else {
        nextWidth = Math.max(MIN_TEXTBOX_WIDTH, Math.min(rightEdge, orig.width - dx));
        nextX = Math.max(0, rightEdge - nextWidth);
      }
      if (currentMode === 'autoWidth') {
        nextMode = 'autoHeight';
      }
    } else if (handle === 'n' || handle === 's') {
      // Vertical edges ('n', 's') — resize height only, switch to fixed size
      if (handle === 's') {
        nextHeight = Math.max(MIN_TEXTBOX_HEIGHT, Math.min(1 - orig.y, orig.height + dy));
      } else {
        nextHeight = Math.max(MIN_TEXTBOX_HEIGHT, Math.min(bottomEdge, orig.height - dy));
        nextY = Math.max(0, bottomEdge - nextHeight);
      }
      nextMode = 'fixed';
    } else {
      // Corners ('nw', 'ne', 'sw', 'se') — resize container width & height without scaling text
      if (handle.includes('e')) {
        nextWidth = Math.max(MIN_TEXTBOX_WIDTH, Math.min(1 - orig.x, orig.width + dx));
      }
      if (handle.includes('w')) {
        nextWidth = Math.max(MIN_TEXTBOX_WIDTH, Math.min(rightEdge, orig.width - dx));
        nextX = Math.max(0, rightEdge - nextWidth);
      }
      if (handle.includes('s')) {
        nextHeight = Math.max(MIN_TEXTBOX_HEIGHT, Math.min(1 - orig.y, orig.height + dy));
      }
      if (handle.includes('n')) {
        nextHeight = Math.max(MIN_TEXTBOX_HEIGHT, Math.min(bottomEdge, orig.height - dy));
        nextY = Math.max(0, bottomEdge - nextHeight);
      }
      nextMode = 'fixed';
    }

    return {
      ...originAnn,
      rect: clampRect({
        x: nextX,
        y: nextY,
        width: nextWidth,
        height: nextHeight,
      }),
      style: {
        ...originAnn.style,
        typography: {
          ...origTypo,
          resizeMode: nextMode,
          backgroundOpacity: 0,
          borderOpacity: 0,
        },
      },
      updatedAt: now,
    };
  }

  // Regular box resize for Callout (unchanged)
  let { x, y, width, height } = orig;
  if (handle.includes('e')) width = Math.max(0.08, orig.width + dx);
  if (handle.includes('s')) height = Math.max(0.04, orig.height + dy);
  if (handle.includes('w')) {
    const nextW = Math.max(0.08, orig.width - dx);
    x = orig.x + (orig.width - nextW);
    width = nextW;
  }
  if (handle.includes('n')) {
    const nextH = Math.max(0.04, orig.height - dy);
    y = orig.y + (orig.height - nextH);
    height = nextH;
  }
  return {
    ...originAnn,
    rect: clampRect({ x, y, width, height }),
    updatedAt: now,
  };
}

/**
 * Filters annotations for the Comments & Review panel matching Margin's ReviewFilter.
 */
export function filterComments(annotations: Annotation[], filter: CommentFilter): Annotation[] {
  const q = filter.search.trim().toLowerCase();
  return annotations
    .filter((ann) => {
      if (filter.tool !== 'all' && ann.tool !== filter.tool) return false;
      if (filter.color !== 'all' && ann.style.color.toLowerCase() !== filter.color.toLowerCase()) {
        return false;
      }
      if (filter.page !== 'all' && ann.page !== filter.page) return false;
      if (filter.author !== 'all') {
        const hasAuthor =
          ann.author === filter.author || ann.replies.some((r) => r.author === filter.author);
        if (!hasAuthor) return false;
      }
      if (q) {
        const hay = [
          ann.text,
          ann.quote ?? '',
          ann.author,
          ...ann.replies.map((r) => `${r.author} ${r.text}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.page !== b.page) return a.page - b.page;
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export interface HistoryState {
  past: HistorySnapshot[];
  present: HistorySnapshot;
  future: HistorySnapshot[];
}

export function createHistory(initial: HistorySnapshot): HistoryState {
  return { past: [], present: initial, future: [] };
}

export function pushHistory(
  state: HistoryState,
  next: HistorySnapshot,
  limit = 60
): HistoryState {
  const past = [...state.past, state.present].slice(-limit);
  return { past, present: next, future: [] };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}
