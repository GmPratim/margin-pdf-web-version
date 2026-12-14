import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAlignmentToRange,
  applyStyleToAll,
  applyStyleToRange,
  clearFormattingInRange,
  getSelectionFormatState,
  plainTextToRichText,
  richTextToPlainText,
  sanitizeLinkUrl,
  toggleListTypeInRange,
} from './richText';
import { DEFAULT_TYPOGRAPHY, type MarkStyle } from '../types/margin';

const BASE_STYLE: MarkStyle = {
  color: '#111827',
  opacity: 100,
  width: 1,
  typography: { ...DEFAULT_TYPOGRAPHY },
};

test('applyStyleToRange formats only selected word without changing surrounding text', () => {
  const doc = plainTextToRichText('Hello Figma world');
  // Select "Figma" -> indices 6..11
  const bolded = applyStyleToRange(doc, 6, 11, { weight: 700, color: '#ec4558', size: 22 });
  assert.equal(richTextToPlainText(bolded), 'Hello Figma world');
  assert.equal(bolded.paragraphs[0].runs.length, 3);
  assert.equal(bolded.paragraphs[0].runs[0].text, 'Hello ');
  assert.equal(bolded.paragraphs[0].runs[0].style?.weight, undefined);
  assert.equal(bolded.paragraphs[0].runs[1].text, 'Figma');
  assert.equal(bolded.paragraphs[0].runs[1].style?.weight, 700);
  assert.equal(bolded.paragraphs[0].runs[1].style?.color, '#ec4558');
  assert.equal(bolded.paragraphs[0].runs[1].style?.size, 22);
  assert.equal(bolded.paragraphs[0].runs[2].text, ' world');
  assert.equal(bolded.paragraphs[0].runs[2].style?.weight, undefined);

  // Selection state reports bold active on "Figma" and inactive on "Hello"
  const stateFigma = getSelectionFormatState(bolded, 6, 11, BASE_STYLE);
  assert.equal(stateFigma.bold, true);
  assert.equal(stateFigma.color, '#ec4558');
  assert.equal(stateFigma.size, 22);

  const stateHello = getSelectionFormatState(bolded, 0, 5, BASE_STYLE);
  assert.equal(stateHello.bold, false);
  assert.equal(stateHello.color, '#111827');
  assert.equal(stateHello.size, 16);
});

test('plainTextToRichText and formatting preserve manual line breaks across paragraphs', () => {
  const doc = plainTextToRichText('Line one\nLine two\nLine three');
  assert.equal(doc.paragraphs.length, 3);
  assert.equal(richTextToPlainText(doc), 'Line one\nLine two\nLine three');

  // Toggle bullet list on paragraphs 0..1 only
  const bulleted = toggleListTypeInRange(doc, 2, 12, 'bullet', false);
  assert.equal(bulleted.paragraphs[0].listType, 'bullet');
  assert.equal(bulleted.paragraphs[1].listType, 'bullet');
  assert.equal(bulleted.paragraphs[2].listType, 'none');

  // Toggling bullet again turns it off
  const toggledOff = toggleListTypeInRange(bulleted, 2, 12, 'bullet', false);
  assert.equal(toggledOff.paragraphs[0].listType, 'none');
  assert.equal(toggledOff.paragraphs[1].listType, 'none');

  // Alignment on paragraph 1 only
  const centered = applyAlignmentToRange(doc, 9, 17, 'center', false);
  assert.equal(centered.paragraphs[0].alignment, undefined);
  assert.equal(centered.paragraphs[1].alignment, 'center');
  assert.equal(centered.paragraphs[2].alignment, undefined);
});

test('applyStyleToAll and clearFormattingInRange update and reset runs cleanly', () => {
  let doc = plainTextToRichText('Alpha beta gamma');
  doc = applyStyleToRange(doc, 6, 10, { italic: true, underline: true, color: '#276aee' });
  doc = applyStyleToAll(doc, { family: 'Georgia' });
  assert.equal(doc.paragraphs[0].runs.every((r) => r.style?.family === 'Georgia'), true);

  // Clear formatting on entire document merges back to a single clean run
  const cleared = clearFormattingInRange(doc, 0, 0, true);
  assert.equal(richTextToPlainText(cleared), 'Alpha beta gamma');
  assert.equal(cleared.paragraphs[0].runs.length, 1);
  assert.equal(cleared.paragraphs[0].runs[0].style, undefined);
});

test('sanitizeLinkUrl allows safe protocols and blocks dangerous schemes', () => {
  assert.equal(sanitizeLinkUrl('https://example.com/docs'), 'https://example.com/docs');
  assert.equal(sanitizeLinkUrl('http://example.org'), 'http://example.org/');
  assert.equal(sanitizeLinkUrl('mailto:team@margin.app'), 'mailto:team@margin.app');
  assert.equal(sanitizeLinkUrl('figma.com'), 'https://figma.com/');

  assert.equal(sanitizeLinkUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeLinkUrl('JAVASCRIPT:void(0)'), null);
  assert.equal(sanitizeLinkUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeLinkUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeLinkUrl('   '), null);
});
