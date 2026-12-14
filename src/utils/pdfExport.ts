import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  rgb,
  degrees,
  LineCapStyle,
  type PDFFont,
} from 'pdf-lib';
import {
  DEFAULT_TYPOGRAPHY,
  type Annotation,
  type FontFamilyOption,
} from '../types/margin';
import { computeCalloutBoxAnchor, computeDefaultCalloutKnee } from './pdfGeometry';
import {
  getAnnotationRichText,
  resolveRunEffectiveStyle,
  sanitizeLinkUrl,
} from './richText';

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(
    Number.isFinite(r) ? r : 0.2,
    Number.isFinite(g) ? g : 0.2,
    Number.isFinite(b) ? b : 0.2
  );
}

function mapFont(family?: FontFamilyOption, bold = false, italic = false): StandardFonts {
  switch (family) {
    case 'Georgia':
    case 'Times':
      if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
      if (bold) return StandardFonts.TimesRomanBold;
      if (italic) return StandardFonts.TimesRomanItalic;
      return StandardFonts.TimesRoman;
    case 'Courier':
      if (bold && italic) return StandardFonts.CourierBoldOblique;
      if (bold) return StandardFonts.CourierBold;
      if (italic) return StandardFonts.CourierOblique;
      return StandardFonts.Courier;
    default:
      if (bold && italic) return StandardFonts.HelveticaBoldOblique;
      if (bold) return StandardFonts.HelveticaBold;
      if (italic) return StandardFonts.HelveticaOblique;
      return StandardFonts.Helvetica;
  }
}

function safePdfText(text: string): string {
  // Replace zero-width spaces and characters outside WinAnsi safely so pdf-lib never throws
  return text
    .replace(/\u200B/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u2122]/g, '?');
}

function measureTextWithSpacing(
  font: PDFFont,
  text: string,
  size: number,
  letterSpacing: number
): number {
  if (!text) return 0;
  const base = font.widthOfTextAtSize(text, size);
  if (!letterSpacing || text.length <= 1) return base;
  return Math.max(0, base + letterSpacing * (text.length - 1));
}

function wrapLines(text: string, maxCharsPerLine: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  const limit = Math.max(8, maxCharsPerLine);
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= limit) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Writes all Margin annotations and page rotations directly into the PDF binary via pdf-lib.
 */
export async function exportAnnotatedPdf(
  sourceBytes: ArrayBuffer,
  annotations: Annotation[],
  rotations: Record<number, number>
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes.slice(0), { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  const fontCache: Partial<Record<StandardFonts, Awaited<ReturnType<typeof pdfDoc.embedFont>>>> = {};
  const getFont = async (sf: StandardFonts) => {
    if (!fontCache[sf]) {
      fontCache[sf] = await pdfDoc.embedFont(sf);
    }
    return fontCache[sf]!;
  };

  for (let i = 0; i < pages.length; i++) {
    const pageNum = i + 1;
    const page = pages[i];
    const { width, height } = page.getSize();

    // Apply user rotation delta on top of original rotation
    const extraRot = rotations[pageNum] ?? 0;
    if (extraRot !== 0) {
      const currentRot = page.getRotation().angle;
      page.setRotation(degrees((currentRot + extraRot) % 360));
    }

    const pageAnnotations = annotations.filter((a) => a.page === pageNum);
    for (const ann of pageAnnotations) {
      const color = hexToRgb(ann.style.color);
      const opacity = Math.max(0, Math.min(1, ann.style.opacity / 100));

      // Helper to convert normalized top-down y to PDF bottom-up y
      const toPdfY = (normY: number) => height * (1 - normY);
      const toPdfX = (normX: number) => width * normX;

      if (ann.tool === 'highlight' && ann.rects) {
        for (const r of ann.rects) {
          page.drawRectangle({
            x: toPdfX(r.x),
            y: toPdfY(r.y + r.height),
            width: r.width * width,
            height: r.height * height,
            color,
            opacity: Math.min(0.45, opacity),
          });
        }
      } else if (ann.tool === 'underline' && ann.rects) {
        for (const r of ann.rects) {
          const y = toPdfY(r.y + r.height) + 1;
          page.drawLine({
            start: { x: toPdfX(r.x), y },
            end: { x: toPdfX(r.x + r.width), y },
            thickness: ann.style.width,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else if ((ann.tool === 'strike' || ann.tool === 'replace') && ann.rects) {
        for (const r of ann.rects) {
          const y = toPdfY(r.y + r.height / 2);
          page.drawLine({
            start: { x: toPdfX(r.x), y },
            end: { x: toPdfX(r.x + r.width), y },
            thickness: ann.style.width,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
        if (ann.tool === 'replace' && ann.text && ann.rects.length > 0) {
          const last = ann.rects[ann.rects.length - 1];
          const font = await getFont(StandardFonts.Helvetica);
          const tx = Math.min(width - 140, toPdfX(last.x + last.width) + 4);
          const ty = toPdfY(last.y);
          page.drawText(ann.text.slice(0, 60), {
            x: tx,
            y: ty + 2,
            size: 9,
            font,
            color,
            opacity,
          });
        }
      } else if (ann.tool === 'wave' && ann.rects) {
        for (const r of ann.rects) {
          const startX = toPdfX(r.x);
          const endX = toPdfX(r.x + r.width);
          const baseY = toPdfY(r.y + r.height) + 1.5;
          const period = 6;
          const amp = 1.6;
          let x = startX;
          let dir = 1;
          while (x < endX) {
            const nextX = Math.min(endX, x + period / 2);
            page.drawLine({
              start: { x, y: baseY + (dir === 1 ? -amp / 2 : amp / 2) },
              end: { x: nextX, y: baseY + (dir === 1 ? amp / 2 : -amp / 2) },
              thickness: Math.max(0.8, ann.style.width),
              color,
              opacity,
              lineCap: LineCapStyle.Round,
            });
            x = nextX;
            dir = -dir;
          }
        }
      } else if (ann.tool === 'insert' && ann.rect) {
        const cx = toPdfX(ann.rect.x + ann.rect.width / 2);
        const bottomY = toPdfY(ann.rect.y + ann.rect.height);
        const topY = toPdfY(ann.rect.y);
        page.drawLine({
          start: { x: cx - 5, y: bottomY },
          end: { x: cx, y: topY },
          thickness: ann.style.width,
          color,
          opacity,
          lineCap: LineCapStyle.Round,
        });
        page.drawLine({
          start: { x: cx, y: topY },
          end: { x: cx + 5, y: bottomY },
          thickness: ann.style.width,
          color,
          opacity,
          lineCap: LineCapStyle.Round,
        });
        if (ann.text) {
          const font = await getFont(StandardFonts.Helvetica);
          page.drawText(ann.text.slice(0, 80), {
            x: Math.max(8, Math.min(width - 150, cx + 8)),
            y: topY,
            size: 10,
            font,
            color,
            opacity,
          });
        }
      } else if ((ann.tool === 'pen' || ann.tool === 'marker') && ann.points && ann.points.length >= 2) {
        for (let idx = 1; idx < ann.points.length; idx++) {
          const p0 = ann.points[idx - 1];
          const p1 = ann.points[idx];
          page.drawLine({
            start: { x: toPdfX(p0.x), y: toPdfY(p0.y) },
            end: { x: toPdfX(p1.x), y: toPdfY(p1.y) },
            thickness: ann.style.width,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
        }
      } else if (ann.tool === 'note' && ann.rect) {
        const bx = toPdfX(ann.rect.x);
        const by = toPdfY(ann.rect.y + ann.rect.height);
        const size = 18;
        page.drawRectangle({
          x: bx,
          y: by,
          width: size,
          height: size,
          color,
          opacity,
          borderColor: rgb(0.25, 0.25, 0.25),
          borderWidth: 0.75,
        });
        if (ann.text) {
          const font = await getFont(StandardFonts.Helvetica);
          page.drawText(ann.text.slice(0, 70), {
            x: Math.min(width - 160, bx + size + 5),
            y: by + 5,
            size: 8.5,
            font,
            color: rgb(0.15, 0.15, 0.2),
          });
        }
      } else if ((ann.tool === 'textBox' || ann.tool === 'callout') && ann.rect) {
        const typo = ann.style.typography;
        const bx = toPdfX(ann.rect.x);
        const by = toPdfY(ann.rect.y + ann.rect.height);
        const bw = ann.rect.width * width;
        const bh = ann.rect.height * height;

        // Draw callout leader line + arrow tip first
        if (ann.tool === 'callout' && ann.tip) {
          const knee = ann.knee ?? computeDefaultCalloutKnee(ann.tip, ann.rect);
          const anchor = computeCalloutBoxAnchor(knee, ann.rect);
          const tx = toPdfX(ann.tip.x);
          const ty = toPdfY(ann.tip.y);
          const kx = toPdfX(knee.x);
          const ky = toPdfY(knee.y);
          const ax = toPdfX(anchor.x);
          const ay = toPdfY(anchor.y);

          page.drawLine({
            start: { x: ax, y: ay },
            end: { x: kx, y: ky },
            thickness: ann.style.width,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });
          page.drawLine({
            start: { x: kx, y: ky },
            end: { x: tx, y: ty },
            thickness: ann.style.width,
            color,
            opacity,
            lineCap: LineCapStyle.Round,
          });

          // Arrowhead wings
          const angle = Math.atan2(ty - ky, tx - kx);
          const headLen = 8;
          for (const spread of [0.45, -0.45]) {
            page.drawLine({
              start: { x: tx, y: ty },
              end: {
                x: tx - headLen * Math.cos(angle + spread),
                y: ty - headLen * Math.sin(angle + spread),
              },
              thickness: ann.style.width,
              color,
              opacity,
              lineCap: LineCapStyle.Round,
            });
          }
        }

        if (ann.tool === 'callout') {
          const bgOp = (typo?.backgroundOpacity ?? 0) / 100;
          const borderOp = (typo?.borderOpacity ?? 0) / 100;
          if (bgOp > 0 || borderOp > 0) {
            page.drawRectangle({
              x: bx,
              y: by,
              width: bw,
              height: bh,
              color: bgOp > 0 ? hexToRgb(typo?.fill ?? '#ffffff') : undefined,
              opacity: bgOp > 0 ? bgOp : undefined,
              borderColor: borderOp > 0 ? color : undefined,
              borderOpacity: borderOp > 0 ? borderOp : undefined,
              borderWidth: borderOp > 0 ? Math.max(1, ann.style.width) : 0,
            });
          }
        }

        if (ann.tool === 'callout' && ann.text) {
          const fontSize = typo?.size ?? 12;
          const font = await getFont(mapFont(typo?.family));
          const pad = 6;
          const maxChars = Math.max(8, Math.floor((bw - pad * 2) / (fontSize * 0.56)));
          const lines = wrapLines(safePdfText(ann.text), maxChars);
          let cursorY = by + bh - fontSize - pad;
          for (const line of lines) {
            if (cursorY < by + 4) break;
            const textWidth = font.widthOfTextAtSize(line, fontSize);
            let drawX = bx + pad;
            if (typo?.alignment === 'center') {
              drawX = bx + Math.max(pad, (bw - textWidth) / 2);
            } else if (typo?.alignment === 'right') {
              drawX = bx + Math.max(pad, bw - textWidth - pad);
            }
            page.drawText(line, {
              x: drawX,
              y: cursorY,
              size: fontSize,
              font,
              color,
              opacity,
            });
            cursorY -= fontSize * 1.3;
          }
        } else if (ann.tool === 'textBox') {
          const richDoc = getAnnotationRichText(ann);
          const baseTypo = typo ?? DEFAULT_TYPOGRAPHY;
          const lineHeightMult = baseTypo.lineHeight ?? 1.35;
          const resizeMode = baseTypo.resizeMode ?? 'autoHeight';
          const isAutoWidth = resizeMode === 'autoWidth';
          const isFixed = resizeMode === 'fixed';

          interface StyledToken {
            text: string;
            isSpace: boolean;
            font: PDFFont;
            size: number;
            color: ReturnType<typeof rgb>;
            opacity: number;
            underline: boolean;
            strikethrough: boolean;
            letterSpacing: number;
            link?: string;
            width: number;
          }

          let cursorY = by + bh;
          let numberedIndex = 0;

          for (const para of richDoc.paragraphs) {
            const alignment = para.alignment ?? baseTypo.alignment ?? 'left';
            const listType = para.listType ?? 'none';
            if (listType === 'number') {
              numberedIndex += 1;
            } else {
              numberedIndex = 0;
            }

            const firstResolved = resolveRunEffectiveStyle(para.runs[0]?.style, ann.style);
            const markerPrefix =
              listType === 'bullet'
                ? '\u2022 '
                : listType === 'number'
                ? `${numberedIndex}. `
                : '';
            const markerFont = await getFont(
              mapFont(firstResolved.family, firstResolved.weight >= 600, firstResolved.italic)
            );
            const indent = markerPrefix
              ? Math.max(12, markerFont.widthOfTextAtSize(markerPrefix, firstResolved.size) + 2)
              : 0;

            const availableWidth = isAutoWidth ? Number.POSITIVE_INFINITY : Math.max(16, bw - indent);

            // Tokenize runs into words + spaces preserving mixed per-run formatting
            const tokens: StyledToken[] = [];
            for (const run of para.runs) {
              const eff = resolveRunEffectiveStyle(run.style, ann.style);
              const isBold = eff.weight >= 600;
              const font = await getFont(mapFont(eff.family, isBold, eff.italic));
              const safeLink = eff.link ? sanitizeLinkUrl(eff.link) ?? undefined : undefined;
              const runColor = hexToRgb(safeLink && !run.style?.color ? '#2563EB' : eff.color);
              const runOpacity = Math.max(0, Math.min(1, eff.opacity / 100));
              const cleaned = safePdfText(run.text);
              const parts = cleaned.match(/\S+|\s+/g) ?? [];
              for (const part of parts) {
                const isSpace = /^\s+$/.test(part);
                const w = measureTextWithSpacing(font, part, eff.size, eff.letterSpacing);
                tokens.push({
                  text: part,
                  isSpace,
                  font,
                  size: eff.size,
                  color: runColor,
                  opacity: runOpacity,
                  underline: eff.underline || Boolean(safeLink),
                  strikethrough: eff.strikethrough,
                  letterSpacing: eff.letterSpacing,
                  link: safeLink,
                  width: w,
                });
              }
            }

            // Wrap tokens into visual lines without scaling or distorting text
            const visualLines: StyledToken[][] = [];
            let currentLine: StyledToken[] = [];
            let currentWidth = 0;

            for (const tok of tokens) {
              if (tok.isSpace && currentLine.length === 0) {
                continue;
              }
              if (
                !isAutoWidth &&
                currentLine.length > 0 &&
                !tok.isSpace &&
                currentWidth + tok.width > availableWidth
              ) {
                // Trim trailing space on wrapped line
                while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
                  currentLine.pop();
                }
                visualLines.push(currentLine);
                currentLine = [tok];
                currentWidth = tok.width;
              } else {
                currentLine.push(tok);
                currentWidth += tok.width;
              }
            }
            while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
              currentLine.pop();
            }
            visualLines.push(currentLine);

            // Render each wrapped line
            for (let lineIdx = 0; lineIdx < visualLines.length; lineIdx++) {
              const lineTokens = visualLines[lineIdx];
              const maxLineFontSize = lineTokens.reduce(
                (m, t) => Math.max(m, t.size),
                firstResolved.size
              );
              const baselineY = cursorY - maxLineFontSize;
              const lineAdvance = maxLineFontSize * lineHeightMult;

              if (isFixed && baselineY < by) {
                break;
              }

              // Draw list marker on the first visual line of a list paragraph
              if (lineIdx === 0 && markerPrefix) {
                page.drawText(markerPrefix, {
                  x: bx,
                  y: baselineY,
                  size: firstResolved.size,
                  font: markerFont,
                  color: hexToRgb(firstResolved.color),
                  opacity: Math.max(0, Math.min(1, firstResolved.opacity / 100)),
                });
              }

              const lineWidth = lineTokens.reduce((sum, t) => sum + t.width, 0);
              const isLastLineOfParagraph = lineIdx === visualLines.length - 1;
              const spaceCount = lineTokens.filter((t) => t.isSpace).length;
              const extraPerSpace =
                alignment === 'justify' &&
                !isLastLineOfParagraph &&
                !isAutoWidth &&
                spaceCount > 0 &&
                availableWidth > lineWidth
                  ? (availableWidth - lineWidth) / spaceCount
                  : 0;

              let drawX = bx + indent;
              if (!isAutoWidth) {
                if (alignment === 'center') {
                  drawX = bx + indent + Math.max(0, (availableWidth - lineWidth) / 2);
                } else if (alignment === 'right') {
                  drawX = bx + indent + Math.max(0, availableWidth - lineWidth);
                }
              }

              for (const tok of lineTokens) {
                const tokAdvance = tok.isSpace ? tok.width + extraPerSpace : tok.width;
                if (!tok.isSpace) {
                  if (Math.abs(tok.letterSpacing) > 0.05 && tok.text.length > 1) {
                    let charX = drawX;
                    for (const ch of tok.text) {
                      page.drawText(ch, {
                        x: charX,
                        y: baselineY,
                        size: tok.size,
                        font: tok.font,
                        color: tok.color,
                        opacity: tok.opacity,
                      });
                      charX += tok.font.widthOfTextAtSize(ch, tok.size) + tok.letterSpacing;
                    }
                  } else {
                    page.drawText(tok.text, {
                      x: drawX,
                      y: baselineY,
                      size: tok.size,
                      font: tok.font,
                      color: tok.color,
                      opacity: tok.opacity,
                    });
                  }

                  if (tok.underline) {
                    page.drawLine({
                      start: { x: drawX, y: baselineY - Math.max(1, tok.size * 0.12) },
                      end: { x: drawX + tok.width, y: baselineY - Math.max(1, tok.size * 0.12) },
                      thickness: Math.max(0.7, tok.size * 0.065),
                      color: tok.color,
                      opacity: tok.opacity,
                    });
                  }

                  if (tok.strikethrough) {
                    page.drawLine({
                      start: { x: drawX, y: baselineY + tok.size * 0.32 },
                      end: { x: drawX + tok.width, y: baselineY + tok.size * 0.32 },
                      thickness: Math.max(0.7, tok.size * 0.065),
                      color: tok.color,
                      opacity: tok.opacity,
                    });
                  }

                  if (tok.link) {
                    const linkAnnot = pdfDoc.context.obj({
                      Type: 'Annot',
                      Subtype: 'Link',
                      Rect: [drawX, baselineY - 2, drawX + tok.width, baselineY + tok.size],
                      Border: [0, 0, 0],
                      A: {
                        Type: 'Action',
                        S: 'URI',
                        URI: PDFString.of(tok.link),
                      },
                    });
                    const linkRef = pdfDoc.context.register(linkAnnot);
                    const annotsKey = PDFName.of('Annots');
                    const existingAnnots = page.node.lookupMaybe(annotsKey, PDFArray);
                    if (existingAnnots) {
                      existingAnnots.push(linkRef);
                    } else {
                      page.node.set(annotsKey, pdfDoc.context.obj([linkRef]));
                    }
                  }
                }
                drawX += tokAdvance;
              }

              cursorY -= lineAdvance;
            }
          }
        }
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Generates a rich, real 3-page PDF document using pdf-lib so users can immediately
 * test text selection, search, highlighting, callouts, notes, rotation, and export.
 */
export async function generateSamplePdf(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  doc.setTitle('Margin Editorial Review Guide');
  doc.setAuthor('Margin Studio');

  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const mono = await doc.embedFont(StandardFonts.Courier);

  const ink = rgb(0.08, 0.1, 0.14);
  const muted = rgb(0.38, 0.43, 0.5);
  const accent = rgb(0.31, 0.27, 0.9);
  const hairline = rgb(0.86, 0.88, 0.91);
  const tint = rgb(0.96, 0.97, 0.99);

  // --- PAGE 1 ---
  const p1 = doc.addPage([612, 792]);
  p1.drawRectangle({ x: 0, y: 742, width: 612, height: 50, color: tint });
  p1.drawLine({ start: { x: 56, y: 742 }, end: { x: 556, y: 742 }, thickness: 0.8, color: hairline });
  p1.drawText('MARGIN PDF WORKSPACE  ·  SAMPLE DOCUMENT', {
    x: 56,
    y: 762,
    size: 9,
    font: sansBold,
    color: accent,
  });
  p1.drawText('Page 1 of 3', { x: 506, y: 762, size: 9, font: mono, color: muted });

  p1.drawText('Designing Calm Document Review Workflows', {
    x: 56,
    y: 696,
    size: 24,
    font: sansBold,
    color: ink,
  });
  p1.drawText('Editorial Specification & Proofreading Field Guide — Version 2.4', {
    x: 56,
    y: 672,
    size: 12,
    font: sans,
    color: muted,
  });

  const p1Body = [
    'Modern technical reviews depend on fast, precise markup that stays directly attached to the page.',
    'Margin brings the clean focus of a native macOS PDF reader to the browser: highlight passages,',
    'flag awkward phrasing with squiggly underlines, sketch quick diagrams with automatic line assist,',
    'and collect threaded review discussions without modifying the original typography underneath.',
    '',
    '1. Text Selection & Proofreading Marks',
    'Drag across any sentence in this document using Highlight (H), Underline (U), Strikethrough (S),',
    'or Squiggly (Q). Use Replace Text (R) to strike out a phrase and propose a cleaner alternative,',
    'or choose Insert Text (I) to drop an insertion caret at the exact point a new clause belongs.',
    '',
    '2. Freehand Ink with Stroke Assist',
    'Select Pen (P) or Marker (M) to annotate directly on the page. When Stroke Assist is enabled in',
    'the Style Inspector, steady horizontal highlights automatically straighten and align with text',
    'baselines, while quick architectural lines snap cleanly to horizontal or vertical axes.',
    '',
    '3. Callouts, Sticky Notes & Resizable Text Boxes',
    'Drop Sticky Notes (N) in the margin for longer commentary, drag Callouts (C) from a specific',
    'figure to an explanatory box, or place styled Text Boxes (T) with custom fonts and alignment.',
    'Switch to Move Annotations (A) at any time to reposition marks or adjust callout arrow handles.',
  ];

  let y = 632;
  for (const line of p1Body) {
    if (!line) {
      y -= 12;
      continue;
    }
    const isHeading = /^\d\.\s/.test(line);
    p1.drawText(line, {
      x: 56,
      y,
      size: isHeading ? 13 : 11,
      font: isHeading ? sansBold : serif,
      color: isHeading ? ink : rgb(0.16, 0.19, 0.24),
    });
    y -= isHeading ? 20 : 17;
  }

  // Summary box at bottom of Page 1
  p1.drawRectangle({
    x: 56,
    y: 112,
    width: 500,
    height: 118,
    color: tint,
    borderColor: hairline,
    borderWidth: 1,
  });
  p1.drawText('Quick Keyboard Reference', {
    x: 74,
    y: 204,
    size: 11,
    font: sansBold,
    color: accent,
  });
  const shortcuts: [string, string][] = [
    ['H / U / S / Q', 'Highlight, Underline, Strikethrough, Squiggly'],
    ['P / M / E', 'Pen, Marker, Eraser (undo restores full gesture)'],
    ['T / N / C / I / R', 'Text Box, Sticky Note, Callout, Insert, Replace'],
    ['V / A / Space', 'Select Text, Move Annotations, Hold to Pan'],
    ['Cmd+F / Cmd+S', 'Find in document / Export annotated PDF'],
  ];
  let sy = 182;
  for (const [keys, desc] of shortcuts) {
    p1.drawText(keys, { x: 74, y: sy, size: 9.5, font: sansBold, color: accent });
    p1.drawText(desc, { x: 196, y: sy, size: 9.5, font: sans, color: ink });
    sy -= 15;
  }

  // --- PAGE 2 ---
  const p2 = doc.addPage([612, 792]);
  p2.drawRectangle({ x: 0, y: 742, width: 612, height: 50, color: tint });
  p2.drawLine({ start: { x: 56, y: 742 }, end: { x: 556, y: 742 }, thickness: 0.8, color: hairline });
  p2.drawText('MARGIN PDF WORKSPACE  ·  BENCHMARKS & REVIEW MATRIX', {
    x: 56,
    y: 762,
    size: 9,
    font: sansBold,
    color: accent,
  });
  p2.drawText('Page 2 of 3', { x: 506, y: 762, size: 9, font: mono, color: muted });

  p2.drawText('Quarterly Print & Typography Audit', {
    x: 56,
    y: 698,
    size: 20,
    font: sansBold,
    color: ink,
  });
  p2.drawText(
    'Use this page to test Callout arrows, table highlighting, page rotation, and search matching.',
    { x: 56, y: 676, size: 11, font: sans, color: muted }
  );

  // Table
  const rows = [
    ['Section', 'Baseline Margin', 'Target Tolerance', 'Review Status'],
    ['Executive Summary', '1.00 in (72 pt)', '+/- 1.5 pt', 'Approved'],
    ['Financial Schedules', '0.75 in (54 pt)', '+/- 1.0 pt', 'Needs Proofread'],
    ['Technical Diagrams', '0.85 in (61 pt)', '+/- 2.0 pt', 'In Review'],
    ['Appendix & Footnotes', '1.10 in (79 pt)', '+/- 1.5 pt', 'Pending Sign-off'],
  ];
  const colX = [64, 210, 345, 455];
  let ty = 626;
  rows.forEach((row, rIdx) => {
    if (rIdx === 0) {
      p2.drawRectangle({ x: 56, y: ty - 8, width: 500, height: 26, color: tint });
    }
    p2.drawLine({
      start: { x: 56, y: ty - 8 },
      end: { x: 556, y: ty - 8 },
      thickness: 0.6,
      color: hairline,
    });
    row.forEach((cell, cIdx) => {
      p2.drawText(cell, {
        x: colX[cIdx],
        y: ty,
        size: rIdx === 0 ? 10 : 10,
        font: rIdx === 0 ? sansBold : cIdx === 1 || cIdx === 2 ? mono : sans,
        color: rIdx === 0 ? accent : ink,
      });
    });
    ty -= 30;
  });

  // Diagram placeholder with clean geometric boxes for callout practice
  p2.drawText('Layout Grid Diagram (Try dragging a Callout arrow here)', {
    x: 56,
    y: 430,
    size: 13,
    font: sansBold,
    color: ink,
  });
  p2.drawRectangle({
    x: 56,
    y: 230,
    width: 500,
    height: 185,
    color: rgb(0.99, 0.99, 1),
    borderColor: hairline,
    borderWidth: 1,
  });
  p2.drawRectangle({
    x: 86,
    y: 260,
    width: 190,
    height: 125,
    color: tint,
    borderColor: accent,
    borderWidth: 1,
  });
  p2.drawText('Primary Column (65ch)', { x: 106, y: 360, size: 10, font: sansBold, color: accent });
  p2.drawText('Body copy & tables align to the', { x: 106, y: 336, size: 9.5, font: serif, color: ink });
  p2.drawText('left baseline grid with 1.6x', { x: 106, y: 320, size: 9.5, font: serif, color: ink });
  p2.drawText('vertical leading for legibility.', { x: 106, y: 304, size: 9.5, font: serif, color: ink });

  p2.drawRectangle({
    x: 310,
    y: 260,
    width: 215,
    height: 125,
    color: tint,
    borderColor: muted,
    borderWidth: 0.8,
  });
  p2.drawText('Annotation Margin', { x: 330, y: 360, size: 10, font: sansBold, color: ink });
  p2.drawText('Dedicated breathing room for', { x: 330, y: 336, size: 9.5, font: serif, color: muted });
  p2.drawText('sticky notes, reviewer threads,', { x: 330, y: 320, size: 9.5, font: serif, color: muted });
  p2.drawText('and callout explanations.', { x: 330, y: 304, size: 9.5, font: serif, color: muted });

  p2.drawText(
    'Reviewer Note: Verify that every exported annotation renders cleanly at both 100% and 200% zoom.',
    { x: 56, y: 184, size: 10.5, font: serif, color: muted }
  );

  // --- PAGE 3 ---
  const p3 = doc.addPage([612, 792]);
  p3.drawRectangle({ x: 0, y: 742, width: 612, height: 50, color: tint });
  p3.drawLine({ start: { x: 56, y: 742 }, end: { x: 556, y: 742 }, thickness: 0.8, color: hairline });
  p3.drawText('MARGIN PDF WORKSPACE  ·  SIGN-OFF CHECKLIST', {
    x: 56,
    y: 762,
    size: 9,
    font: sansBold,
    color: accent,
  });
  p3.drawText('Page 3 of 3', { x: 506, y: 762, size: 9, font: mono, color: muted });

  p3.drawText('Export & Collaboration Standards', {
    x: 56,
    y: 698,
    size: 20,
    font: sansBold,
    color: ink,
  });

  const p3Body = [
    'When you click Save PDF (or press Cmd/Ctrl+S), Margin writes every highlight, underline,',
    'strikethrough, squiggly wave, ink stroke, sticky note, callout arrow, and page rotation',
    'directly into a standard PDF file locally in your browser. Your documents never leave',
    'your device, and recent files with their full comment threads stay ready on your next visit.',
    '',
    'Release Verification Checklist',
    '[ ] Confirm all reviewer threads in the Comments panel have been addressed or replied to.',
    '[ ] Bookmark key reference pages so stakeholders can jump directly from the sidebar.',
    '[ ] Rotate any landscape schematics clockwise so the exported file prints consistently.',
    '[ ] Save an annotated copy and inspect it in your preferred PDF viewer before distribution.',
  ];

  let y3 = 648;
  for (const line of p3Body) {
    if (!line) {
      y3 -= 14;
      continue;
    }
    const isHeading = line === 'Release Verification Checklist';
    p3.drawText(line, {
      x: 56,
      y: y3,
      size: isHeading ? 13 : 11,
      font: isHeading ? sansBold : line.startsWith('[ ]') ? mono : serif,
      color: isHeading ? ink : rgb(0.16, 0.19, 0.24),
    });
    y3 -= isHeading ? 22 : 18;
  }

  const bytes = await doc.save();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
