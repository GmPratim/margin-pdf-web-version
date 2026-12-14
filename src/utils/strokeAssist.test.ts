import test from 'node:test';
import assert from 'node:assert/strict';
import { adjustInkStroke, simplifyPoints } from './strokeAssist';

test('marker stroke assist straightens nearly-horizontal highlight into 2-point line', () => {
  const wavyHorizontal = [
    { x: 0.1, y: 0.5 },
    { x: 0.25, y: 0.504 },
    { x: 0.4, y: 0.497 },
    { x: 0.55, y: 0.503 },
    { x: 0.7, y: 0.501 },
  ];
  const result = adjustInkStroke(wavyHorizontal, {
    kind: 'marker',
    enabled: true,
    strokeWidthPt: 14,
    pageWidthPt: 612,
    pageHeightPt: 792,
    scale: 1,
  });
  assert.equal(result.length, 2);
  assert.ok(Math.abs(result[0].y - result[1].y) < 1e-6);
  assert.ok(Math.abs(result[0].x - 0.1) < 1e-6);
  assert.ok(Math.abs(result[1].x - 0.7) < 1e-6);
});

test('marker stroke assist snaps to nearby text line baseline', () => {
  const stroke = [
    { x: 0.1, y: 0.504 },
    { x: 0.3, y: 0.506 },
    { x: 0.5, y: 0.505 },
  ];
  const targetMidY = 396; // exactly 0.5 of 792pt page
  const result = adjustInkStroke(stroke, {
    kind: 'marker',
    enabled: true,
    strokeWidthPt: 14,
    pageWidthPt: 612,
    pageHeightPt: 792,
    scale: 1,
    textLineCentersPt: [{ minX: 40, maxX: 500, midY: targetMidY, height: 14 }],
  });
  assert.equal(result.length, 2);
  assert.ok(Math.abs(result[0].y - 0.5) < 1e-4);
  assert.ok(Math.abs(result[1].y - 0.5) < 1e-4);
});

test('pen stroke assist preserves genuinely curved stroke', () => {
  const curve = [
    { x: 0.1, y: 0.2 },
    { x: 0.25, y: 0.35 },
    { x: 0.4, y: 0.2 },
    { x: 0.55, y: 0.35 },
  ];
  const result = adjustInkStroke(curve, {
    kind: 'pen',
    enabled: true,
    strokeWidthPt: 2,
    pageWidthPt: 612,
    pageHeightPt: 792,
    scale: 1,
  });
  assert.equal(result.length, curve.length);
});

test('stroke assist returns original points when disabled', () => {
  const stroke = [
    { x: 0.1, y: 0.5 },
    { x: 0.3, y: 0.502 },
    { x: 0.5, y: 0.501 },
  ];
  const result = adjustInkStroke(stroke, {
    kind: 'marker',
    enabled: false,
    strokeWidthPt: 14,
    pageWidthPt: 612,
    pageHeightPt: 792,
    scale: 1,
  });
  assert.deepEqual(result, stroke);
});

test('simplifyPoints drops micro-jitter while preserving endpoints', () => {
  const raw = [
    { x: 0.1, y: 0.1 },
    { x: 0.1005, y: 0.1005 },
    { x: 0.101, y: 0.1008 },
    { x: 0.2, y: 0.2 },
    { x: 0.3, y: 0.25 },
  ];
  const out = simplifyPoints(raw, 0.01);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], raw[0]);
  assert.deepEqual(out[out.length - 1], raw[raw.length - 1]);
});
