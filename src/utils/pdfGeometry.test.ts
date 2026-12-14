import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createHistory,
  filterComments,
  hitTestAnnotation,
  pagePointToViewPoint,
  pushHistory,
  redoHistory,
  resizeAnnotationByHandle,
  translateAnnotation,
  undoHistory,
  viewPointToPagePoint,
} from './pdfGeometry';
import { EMPTY_COMMENT_FILTER, type Annotation } from '../types/margin';

test('viewPointToPagePoint and pagePointToViewPoint are inverses for all rotations', () => {
  const sample = { x: 0.23, y: 0.71 };
  for (const rot of [0, 90, 180, 270]) {
    const view = pagePointToViewPoint(sample, rot);
    const back = viewPointToPagePoint(view, rot);
    assert.ok(Math.abs(back.x - sample.x) < 1e-9, `x failed for ${rot}`);
    assert.ok(Math.abs(back.y - sample.y) < 1e-9, `y failed for ${rot}`);
  }
});

test('hitTestAnnotation detects ink strokes and misses distant points', () => {
  const penAnn: Annotation = {
    id: 'pen-1',
    page: 1,
    tool: 'pen',
    style: { color: '#276aee', opacity: 100, width: 2 },
    points: [
      { x: 0.1, y: 0.2 },
      { x: 0.5, y: 0.2 },
    ],
    text: '',
    author: 'Reviewer',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    replies: [],
  };
  assert.equal(hitTestAnnotation(penAnn, { x: 0.3, y: 0.205 }), true);
  assert.equal(hitTestAnnotation(penAnn, { x: 0.3, y: 0.6 }), false);
});

test('translateAnnotation moves callout box, tip, and knee together', () => {
  const callout: Annotation = {
    id: 'c-1',
    page: 1,
    tool: 'callout',
    style: { color: '#276aee', opacity: 100, width: 1.5 },
    rect: { x: 0.4, y: 0.4, width: 0.2, height: 0.1 },
    tip: { x: 0.2, y: 0.3 },
    knee: { x: 0.35, y: 0.45 },
    text: 'Check this value',
    author: 'Reviewer',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    replies: [],
  };
  const moved = translateAnnotation(callout, 0.1, -0.05);
  assert.ok(Math.abs(moved.rect!.x - 0.5) < 1e-9);
  assert.ok(Math.abs(moved.tip!.x - 0.3) < 1e-9);
  assert.ok(Math.abs(moved.knee!.y - 0.4) < 1e-9);
});

test('filterComments filters by tool, page, author, and reply text', () => {
  const list: Annotation[] = [
    {
      id: 'a1',
      page: 1,
      tool: 'note',
      style: { color: '#ffd333', opacity: 100, width: 1 },
      rect: { x: 0.1, y: 0.1, width: 0.04, height: 0.04 },
      text: 'Margin check',
      author: 'Alice',
      createdAt: '2026-01-01T01:00:00Z',
      updatedAt: '2026-01-01T01:00:00Z',
      replies: [
        { id: 'r1', author: 'Bob', text: 'Looks aligned', createdAt: '2026-01-01T02:00:00Z' },
      ],
    },
    {
      id: 'a2',
      page: 2,
      tool: 'highlight',
      style: { color: '#29bf85', opacity: 46, width: 1.5 },
      rects: [{ x: 0.2, y: 0.2, width: 0.3, height: 0.03 }],
      quote: 'Quarterly schedule',
      text: '',
      author: 'Cara',
      createdAt: '2026-01-01T01:30:00Z',
      updatedAt: '2026-01-01T01:30:00Z',
      replies: [],
    },
  ];

  assert.equal(filterComments(list, { ...EMPTY_COMMENT_FILTER, tool: 'note' }).length, 1);
  assert.equal(filterComments(list, { ...EMPTY_COMMENT_FILTER, search: 'aligned' })[0].id, 'a1');
  assert.equal(filterComments(list, { ...EMPTY_COMMENT_FILTER, author: 'Bob' })[0].id, 'a1');
  assert.equal(filterComments(list, { ...EMPTY_COMMENT_FILTER, page: 2 })[0].id, 'a2');
});

test('undoHistory and redoHistory transition snapshots cleanly', () => {
  let history = createHistory({ annotations: [], rotations: {} });
  history = pushHistory(history, { annotations: [], rotations: { 1: 90 } });
  history = pushHistory(history, { annotations: [], rotations: { 1: 180 } });
  assert.equal(history.present.rotations[1], 180);

  history = undoHistory(history);
  assert.equal(history.present.rotations[1], 90);

  history = undoHistory(history);
  assert.equal(history.present.rotations[1], undefined);

  history = redoHistory(history);
  assert.equal(history.present.rotations[1], 90);
});

test('resizeAnnotationByHandle performs Figma-style container resizing without altering font size', () => {
  const textAnn: Annotation = {
    id: 'txt-1',
    page: 1,
    tool: 'textBox',
    style: {
      color: '#111827',
      opacity: 100,
      width: 1,
      typography: {
        family: 'Helvetica',
        size: 16,
        weight: 400,
        alignment: 'left',
        lineHeight: 1.35,
        letterSpacing: 0,
        resizeMode: 'autoWidth',
        fill: '#ffffff',
        backgroundOpacity: 0,
        borderOpacity: 0,
      },
    },
    rect: { x: 0.2, y: 0.3, width: 0.2, height: 0.1 },
    text: 'Figma Reflow Heading',
    author: 'Reviewer',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    replies: [],
  };

  // 1. Right side ('e'): changes ONLY width, anchors left edge, preserves font size, switches autoWidth -> autoHeight
  const rightGrown = resizeAnnotationByHandle(textAnn, 'e', 0.1, 0.08);
  assert.ok(Math.abs(rightGrown.rect!.x - 0.2) < 1e-6);
  assert.ok(Math.abs(rightGrown.rect!.y - 0.3) < 1e-6);
  assert.ok(Math.abs(rightGrown.rect!.width - 0.3) < 1e-6);
  assert.ok(Math.abs(rightGrown.rect!.height - 0.1) < 1e-6);
  assert.equal(rightGrown.style.typography?.size, 16);
  assert.equal(rightGrown.style.typography?.resizeMode, 'autoHeight');

  // 2. Left side ('w'): anchors right edge (0.4), changes width only, preserves font size, switches autoWidth -> autoHeight
  const leftShrunk = resizeAnnotationByHandle(textAnn, 'w', 0.05, 0.08);
  assert.ok(Math.abs(leftShrunk.rect!.x - 0.25) < 1e-6);
  assert.ok(Math.abs(leftShrunk.rect!.x + leftShrunk.rect!.width - 0.4) < 1e-6);
  assert.ok(Math.abs(leftShrunk.rect!.y - 0.3) < 1e-6);
  assert.ok(Math.abs(leftShrunk.rect!.height - 0.1) < 1e-6);
  assert.equal(leftShrunk.style.typography?.size, 16);
  assert.equal(leftShrunk.style.typography?.resizeMode, 'autoHeight');

  // 3. Bottom side ('s'): changes ONLY height, switches to 'fixed', preserves font size
  const bottomGrown = resizeAnnotationByHandle(textAnn, 's', 0.1, 0.05);
  assert.ok(Math.abs(bottomGrown.rect!.x - 0.2) < 1e-6);
  assert.ok(Math.abs(bottomGrown.rect!.y - 0.3) < 1e-6);
  assert.ok(Math.abs(bottomGrown.rect!.width - 0.2) < 1e-6);
  assert.ok(Math.abs(bottomGrown.rect!.height - 0.15) < 1e-6);
  assert.equal(bottomGrown.style.typography?.size, 16);
  assert.equal(bottomGrown.style.typography?.resizeMode, 'fixed');

  // 4. Top side ('n'): anchors bottom edge (0.4), changes height only, switches to 'fixed', preserves font size
  const topGrown = resizeAnnotationByHandle(textAnn, 'n', 0.1, -0.05);
  assert.ok(Math.abs(topGrown.rect!.x - 0.2) < 1e-6);
  assert.ok(Math.abs(topGrown.rect!.y - 0.25) < 1e-6);
  assert.ok(Math.abs(topGrown.rect!.y + topGrown.rect!.height - 0.4) < 1e-6);
  assert.ok(Math.abs(topGrown.rect!.width - 0.2) < 1e-6);
  assert.equal(topGrown.style.typography?.size, 16);
  assert.equal(topGrown.style.typography?.resizeMode, 'fixed');

  // 5. Corner ('se'): resizes container width & height, switches to 'fixed', NEVER scales font size
  const cornerGrown = resizeAnnotationByHandle(textAnn, 'se', 0.1, 0.05);
  assert.equal(cornerGrown.style.typography?.size, 16);
  assert.equal(cornerGrown.style.typography?.resizeMode, 'fixed');
  assert.ok(Math.abs(cornerGrown.rect!.width - 0.3) < 1e-6);
  assert.ok(Math.abs(cornerGrown.rect!.height - 0.15) < 1e-6);
  assert.equal(cornerGrown.style.typography?.backgroundOpacity, 0);
  assert.equal(cornerGrown.style.typography?.borderOpacity, 0);
});
