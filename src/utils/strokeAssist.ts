import type { Point } from '../types/margin';

export interface StrokeAssistOptions {
  kind: 'pen' | 'marker';
  enabled: boolean;
  strokeWidthPt: number;
  pageWidthPt: number;
  pageHeightPt: number;
  scale: number;
  /** Optional text line vertical centers in page pt coordinates for marker snapping */
  textLineCentersPt?: { minX: number; maxX: number; midY: number; height: number }[];
}

/**
 * Direct TypeScript port of Margin's StrokeAssist.swift.
 * Straightens nearly-horizontal marker strokes (and snaps to nearby text lines),
 * and straightens steady pen/marker lines to clean segments with horizontal/vertical snap.
 */
export function adjustInkStroke(
  normalizedPoints: Point[],
  options: StrokeAssistOptions
): Point[] {
  const { enabled, kind, strokeWidthPt, pageWidthPt, pageHeightPt, scale, textLineCentersPt } =
    options;
  if (!enabled || normalizedPoints.length < 2 || pageWidthPt <= 0 || pageHeightPt <= 0) {
    return normalizedPoints;
  }

  // Convert normalized 0..1 coordinates to PDF point space for geometric parity with Swift
  const pts = normalizedPoints.map((p) => ({
    x: p.x * pageWidthPt,
    y: p.y * pageHeightPt,
  }));

  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const span = Math.abs(dx);

  const toNormalized = (p: { x: number; y: number }): Point => ({
    x: Math.min(1, Math.max(0, p.x / pageWidthPt)),
    y: Math.min(1, Math.max(0, p.y / pageHeightPt)),
  });

  // 1. Marker horizontal line-assist (with optional text-line snapping)
  if (
    kind === 'marker' &&
    span >= Math.max(6, 10 / Math.max(0.1, scale)) &&
    Math.abs(dy) <= Math.min(span * 0.32, Math.max(6, strokeWidthPt, Math.min(14, span * 0.12)))
  ) {
    let area = 0;
    let progress = 0;
    let low = a.y;
    let high = a.y;
    let previous = a;
    let monotonic = true;

    for (let i = 1; i < pts.length; i++) {
      const point = pts[i];
      const distance = (point.x - a.x) * (dx < 0 ? -1 : 1);
      if (distance < progress - Math.min(8, Math.max(2, span * 0.06))) {
        monotonic = false;
        break;
      }
      if (distance > progress) {
        area += ((distance - progress) * (previous.y + point.y)) / 2;
        progress = distance;
      }
      low = Math.min(low, point.y);
      high = Math.max(high, point.y);
      previous = point;
    }

    if (monotonic && progress > 0) {
      let center = area / progress;
      const tolerance = Math.min(
        span * 0.28,
        Math.max(3.5, strokeWidthPt * 0.78, Math.min(9, span * 0.07))
      );
      if (Math.max(high - center, center - low) <= tolerance) {
        if (textLineCentersPt && textLineCentersPt.length > 0) {
          const radius = Math.min(10, Math.max(3.5, strokeWidthPt * 0.75));
          const minX = Math.min(a.x, b.x);
          const maxX = Math.max(a.x, b.x);
          let bestDist = Infinity;
          let bestMidY: number | null = null;

          for (const line of textLineCentersPt) {
            const overlapsX = line.maxX >= minX && line.minX <= maxX;
            const distY = Math.abs(line.midY - center);
            if (
              overlapsX &&
              line.height >= 3 &&
              line.height <= 60 &&
              distY <= Math.min(radius, line.height * 0.52) &&
              distY < bestDist
            ) {
              bestDist = distY;
              bestMidY = line.midY;
            }
          }
          if (bestMidY !== null) {
            center = bestMidY;
          }
        }
        return [toNormalized({ x: a.x, y: center }), toNormalized({ x: b.x, y: center })];
      }
    }
  }

  // 2. General straight-line straightening for Pen and Marker
  if (d < Math.max(8, 14 / Math.max(0.1, scale))) {
    return normalizedPoints;
  }

  const tolerance = Math.min(d * 0.14, Math.min(9, Math.max(2.8, d * 0.045)));
  let peak = 0;
  for (const p of pts) {
    const forward = ((p.x - a.x) * dx + (p.y - a.y) * dy) / d;
    const across = Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / d;
    if (across > tolerance || forward < -tolerance || forward > d + tolerance) {
      return normalizedPoints;
    }
    peak = Math.max(peak, forward);
    const backtrack = peak - forward;
    if (backtrack > Math.max(2.5, d * 0.055)) {
      return normalizedPoints;
    }
  }

  const first = { ...a };
  const end = { ...b };
  const snap = Math.min(9, d * 0.07);
  if (Math.abs(dy) <= snap) {
    const midY = (a.y + b.y) / 2;
    first.y = midY;
    end.y = midY;
  } else if (Math.abs(dx) <= snap) {
    const midX = (a.x + b.x) / 2;
    first.x = midX;
    end.x = midX;
  }

  return [toNormalized(first), toNormalized(end)];
}

/**
 * Downsamples dense pointer points to keep SVG/PDF ink paths lightweight and smooth.
 */
export function simplifyPoints(points: Point[], minDelta = 0.0025): Point[] {
  if (points.length <= 2) return points;
  const out: Point[] = [points[0]];
  let last = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minDelta) {
      out.push(p);
      last = p;
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
