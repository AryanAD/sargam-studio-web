import { jsPDF } from 'jspdf';
import type {
  BansuriFingeringMode,
  FluteProfile,
  HoleState,
  NotationMode,
  ResolvedNote,
  SongSection,
} from '../music/types';
import type { PdfExportOptions, PdfExportResult } from './types';

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

// Logical A4 canvas coordinates at 96 DPI, rendered at 2x DPR for crisp print/mobile quality.
const PAGE_W = 794;
const PAGE_H = 1123;
const CANVAS_DPR = 2;

const MARGIN_X = 36;
const MARGIN_TOP = 30;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_TOP_Y = PAGE_H - 40;
const CONTENT_BOTTOM_Y = FOOTER_TOP_Y - 12;

const FIRST_PAGE_HEADER_H = 148;
const CONTINUATION_HEADER_H = 34;

const CARDS_PER_ROW = 6;
const CARD_GAP_X = 8;
const CARD_GAP_Y = 8;
const CARD_W = (CONTENT_W - CARD_GAP_X * (CARDS_PER_ROW - 1)) / CARDS_PER_ROW;
const CARD_H = 78;

const FONT_SANS =
  "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_DEVANAGARI =
  "'Noto Sans Devanagari', 'Nirmala UI', 'Kohinoor Devanagari', 'Mangal', 'Inter', sans-serif";

type PageBlock =
  | {
      kind: 'sectionHeader';
      section: SongSection;
      descLines: string[];
      tipLines: string[];
      height: number;
    }
  | {
      kind: 'noteRow';
      notes: readonly ResolvedNote[];
      height: number;
    };

interface PagePlan {
  pageNumber: number;
  isFirstPage: boolean;
  blocks: PageBlock[];
}

function sanitizePdfFilename(title: string, fallbackId: string): string {
  const base = (title || fallbackId || 'sargam-song')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'sargam-song'}-sargam-chart.pdf`;
}

function formatFluteLabel(profile: FluteProfile): string {
  if (!profile.lengthInches || profile.name.includes(profile.lengthInches)) {
    return profile.name;
  }
  return `${profile.name} (${profile.lengthInches})`;
}

function formatFingeringModeLabel(mode: BansuriFingeringMode): string {
  return mode === 'beginner_6_closed' ? '6-Closed Beginner' : '3-Closed Hindustani';
}

function formatNotationModeLabel(mode: NotationMode): string {
  if (mode === 'devanagari') return 'Devanagari';
  if (mode === 'western') return 'Western';
  return 'English Sargam';
}

function formatBeatsBadge(beats: number): string {
  const rounded = Math.round(beats * 100) / 100;
  return `${rounded}b`;
}

function getPrimaryNoteLabel(note: ResolvedNote, notation: NotationMode): string {
  if (notation === 'devanagari') return note.devanagariLabel;
  if (notation === 'western') return note.westernNote;
  return note.englishLabel;
}

function getSecondaryNoteLabel(note: ResolvedNote, notation: NotationMode): string {
  if (notation === 'western') return note.englishLabel;
  return note.westernNote;
}

function wrapText(
  text: string,
  maxWidth: number,
  measure: (sample: string) => number,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || measure(candidate) <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function buildPagePlans(
  options: PdfExportOptions,
  measureText: (text: string, fontSizePx: number) => number,
): PagePlan[] {
  const pages: PagePlan[] = [];
  let currentPage: PagePlan = {
    pageNumber: 1,
    isFirstPage: true,
    blocks: [],
  };
  let cursorY = MARGIN_TOP + FIRST_PAGE_HEADER_H + 14;

  const startNewPage = () => {
    pages.push(currentPage);
    currentPage = {
      pageNumber: pages.length + 1,
      isFirstPage: false,
      blocks: [],
    };
    cursorY = MARGIN_TOP + CONTINUATION_HEADER_H + 14;
  };

  for (const entry of options.resolvedSections) {
    const { section, notes } = entry;
    const descLines = section.description
      ? wrapText(section.description, CONTENT_W - 14, (s) => measureText(s, 10.5))
      : [];
    const tipLines = section.tip
      ? wrapText(`Tip: ${section.tip}`, CONTENT_W - 24, (s) => measureText(s, 10))
      : [];

    const titleH = 22;
    const descH = descLines.length > 0 ? descLines.length * 14 + 4 : 0;
    const tipH = tipLines.length > 0 ? tipLines.length * 13.5 + 14 : 0;
    const headerBlockH = titleH + descH + tipH + 8;

    const noteRows: ResolvedNote[][] = [];
    for (let i = 0; i < notes.length; i += CARDS_PER_ROW) {
      noteRows.push(notes.slice(i, i + CARDS_PER_ROW));
    }

    const firstRowH = noteRows.length > 0 ? CARD_H + CARD_GAP_Y : 0;
    // Keep section header together with at least its first row of note cards.
    if (
      currentPage.blocks.length > 0 &&
      cursorY + headerBlockH + firstRowH > CONTENT_BOTTOM_Y
    ) {
      startNewPage();
    }

    currentPage.blocks.push({
      kind: 'sectionHeader',
      section,
      descLines,
      tipLines,
      height: headerBlockH,
    });
    cursorY += headerBlockH;

    for (const row of noteRows) {
      const rowH = CARD_H + CARD_GAP_Y;
      if (currentPage.blocks.length > 0 && cursorY + CARD_H > CONTENT_BOTTOM_Y) {
        startNewPage();
      }
      currentPage.blocks.push({
        kind: 'noteRow',
        notes: row,
        height: rowH,
      });
      cursorY += rowH;
    }

    cursorY += 10;
  }

  pages.push(currentPage);
  return pages;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawHoleCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  state: HoleState,
): void {
  ctx.save();
  // Base white fill
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = state === 1 ? '#1c1917' : '#ffffff';
  ctx.fill();

  // Crisp left-semicircle for half-hole (0.5)
  if (state === 0.5) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI / 2, (3 * Math.PI) / 2, false);
    ctx.closePath();
    ctx.fillStyle = '#1c1917';
    ctx.fill();
  }

  // Outer ring stroke
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

function drawMiniBansuriHoles(
  ctx: CanvasRenderingContext2D,
  cardX: number,
  cardW: number,
  centerY: number,
  holes: readonly [HoleState, HoleState, HoleState, HoleState, HoleState, HoleState],
): void {
  const radius = 4.6;
  const step = 13.5;
  const handGap = 5;
  const totalWidth = step * 5 + handGap;
  const startX = cardX + (cardW - totalWidth) / 2;

  for (let i = 0; i < 6; i++) {
    const extraGap = i >= 3 ? handGap : 0;
    const cx = startX + i * step + extraGap;
    drawHoleCircle(ctx, cx, centerY, radius, holes[i]);
  }
}

function drawFirstPageHeader(
  ctx: CanvasRenderingContext2D,
  options: PdfExportOptions,
): void {
  const x = MARGIN_X;
  const y = MARGIN_TOP;
  const bannerH = 114;

  // Main dark editorial banner
  drawRoundedRect(ctx, x, y, CONTENT_W, bannerH, 10);
  ctx.fillStyle = '#1c1917';
  ctx.fill();

  // Warm amber top accent bar
  drawRoundedRect(ctx, x, y, CONTENT_W, 5, 4);
  ctx.fillStyle = '#d97706';
  ctx.fill();

  // Brand title
  ctx.font = `700 10.5px ${FONT_SANS}`;
  ctx.fillStyle = '#f59e0b';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('SARGAM STUDIO', x + 18, y + 15);

  // Right-side badges (Fingering Mode + Notation Mode)
  const modeText = `${formatFingeringModeLabel(options.fingeringMode)}  ·  ${formatNotationModeLabel(options.notation)}`;
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = '#e7e5e4';
  ctx.textAlign = 'right';
  ctx.fillText(modeText, x + CONTENT_W - 18, y + 15);

  // Song title
  ctx.textAlign = 'left';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillStyle = '#fafaf9';
  ctx.fillText(options.song.title, x + 18, y + 34, CONTENT_W - 36);

  // Artist & Raga hint
  const subtitle = options.song.ragaHint
    ? `${options.song.artist}  ·  ${options.song.ragaHint}`
    : options.song.artist;
  ctx.font = `400 11.5px ${FONT_SANS}`;
  ctx.fillStyle = '#d6d3d1';
  ctx.fillText(subtitle, x + 18, y + 63, CONTENT_W - 36);

  // Metadata strip inside banner
  const fluteLabel = formatFluteLabel(options.fluteProfile);
  const metaItems = [
    `Key: ${options.song.detectedKey}`,
    `Tempo: ${Math.round(options.bpm)} BPM`,
    `Flute: ${fluteLabel}`,
  ];
  ctx.font = `600 10.5px ${FONT_SANS}`;
  ctx.fillStyle = '#fde68a';
  ctx.fillText(metaItems.join('   |   '), x + 18, y + 87, CONTENT_W - 36);

  // Legend bar below banner
  const legendY = y + bannerH + 8;
  const legendH = 26;
  drawRoundedRect(ctx, x, legendY, CONTENT_W, legendH, 6);
  ctx.fillStyle = '#f5f5f4';
  ctx.fill();
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 1;
  ctx.stroke();

  const cy = legendY + legendH / 2;
  let lx = x + 16;

  drawHoleCircle(ctx, lx, cy, 4.5, 1);
  lx += 10;
  ctx.font = `600 10px ${FONT_SANS}`;
  ctx.fillStyle = '#292524';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Closed', lx, cy);
  lx += 48;

  drawHoleCircle(ctx, lx, cy, 4.5, 0.5);
  lx += 10;
  ctx.fillText('Half-hole', lx, cy);
  lx += 60;

  drawHoleCircle(ctx, lx, cy, 4.5, 0);
  lx += 10;
  ctx.fillText('Open', lx, cy);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#78716c';
  ctx.font = `500 9.5px ${FONT_SANS}`;
  ctx.fillText('Holes left to right: L1 L2 L3 · R1 R2 R3', x + CONTENT_W - 14, cy);
}

function drawContinuationHeader(
  ctx: CanvasRenderingContext2D,
  options: PdfExportOptions,
): void {
  const y = MARGIN_TOP;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${FONT_SANS}`;
  ctx.fillStyle = '#1c1917';
  ctx.fillText(
    `Sargam Studio — ${options.song.title}`,
    MARGIN_X,
    y + 12,
    CONTENT_W * 0.6,
  );

  ctx.textAlign = 'right';
  ctx.font = `500 10px ${FONT_SANS}`;
  ctx.fillStyle = '#57534e';
  ctx.fillText(
    `${formatFluteLabel(options.fluteProfile)} · ${formatFingeringModeLabel(options.fingeringMode)}`,
    MARGIN_X + CONTENT_W,
    y + 12,
    CONTENT_W * 0.4,
  );

  ctx.beginPath();
  ctx.moveTo(MARGIN_X, y + 26);
  ctx.lineTo(MARGIN_X + CONTENT_W, y + 26);
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawNoteCard(
  ctx: CanvasRenderingContext2D,
  note: ResolvedNote,
  x: number,
  y: number,
  notation: NotationMode,
): void {
  // Card container
  drawRoundedRect(ctx, x, y, CARD_W, CARD_H, 7);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle octave indicator bar on top edge
  if (note.bansuri.octave === 'taar' || note.bansuri.octave === 'mandra') {
    drawRoundedRect(ctx, x + 1, y + 1, CARD_W - 2, 3, 2);
    ctx.fillStyle = note.bansuri.octave === 'taar' ? '#d97706' : '#0284c7';
    ctx.fill();
  }

  // Primary Swara Label (strip U+0307 and draw real Canvas overdot for Taar glyphs)
  const rawLabel = getPrimaryNoteLabel(note, notation);
  const hasTaarDot = rawLabel.includes('\u0307');
  const displayLabel = hasTaarDot ? rawLabel.replace(/\u0307/g, '') : rawLabel;
  const isDevanagari = notation === 'devanagari';

  ctx.save();
  ctx.font = isDevanagari ? `700 18px ${FONT_DEVANAGARI}` : `700 17px ${FONT_SANS}`;
  ctx.fillStyle = '#1c1917';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const labelX = x + 9;
  const labelY = y + 30;
  ctx.fillText(displayLabel, labelX, labelY);

  if (hasTaarDot) {
    const metrics = ctx.measureText(displayLabel);
    const dotCx = labelX + metrics.width / 2;
    const dotCy = labelY - 17.5;
    ctx.beginPath();
    ctx.arc(dotCx, dotCy, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#1c1917';
    ctx.fill();
  }
  ctx.restore();

  // Beat badge on top-right
  const beatText = formatBeatsBadge(note.event.beats);
  ctx.save();
  ctx.font = `700 9.5px ${FONT_SANS}`;
  const badgeTextW = ctx.measureText(beatText).width;
  const badgeW = Math.max(24, badgeTextW + 10);
  const badgeH = 16;
  const badgeX = x + CARD_W - badgeW - 7;
  const badgeY = y + 10;

  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 8);
  ctx.fillStyle = '#fef3c7';
  ctx.fill();

  ctx.fillStyle = '#92400e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(beatText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);
  ctx.restore();

  // Secondary pitch label (Western pitch, or English swara if Western is primary)
  ctx.save();
  ctx.font = `500 10px ${FONT_SANS}`;
  ctx.fillStyle = '#57534e';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(getSecondaryNoteLabel(note, notation), x + 9, y + 44);

  if (note.event.ornament) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#a8a29e';
    ctx.font = `500 8.5px ${FONT_SANS}`;
    ctx.fillText(note.event.ornament, x + CARD_W - 8, y + 44);
  }
  ctx.restore();

  // Miniature 6-hole bansuri diagram
  drawMiniBansuriHoles(ctx, x, CARD_W, y + 63, note.bansuri.holes);
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  pageNumber: number,
  totalPages: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, FOOTER_TOP_Y);
  ctx.lineTo(MARGIN_X + CONTENT_W, FOOTER_TOP_Y);
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 1;
  ctx.stroke();

  const textY = FOOTER_TOP_Y + 14;
  ctx.font = `500 9.5px ${FONT_SANS}`;
  ctx.fillStyle = '#78716c';
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText('sargam-studio-web', MARGIN_X, textY);

  ctx.textAlign = 'right';
  ctx.fillText(`Page ${pageNumber} of ${totalPages}`, MARGIN_X + CONTENT_W, textY);
  ctx.restore();
}

function renderPageToCanvas(
  plan: PagePlan,
  totalPages: number,
  options: PdfExportOptions,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * CANVAS_DPR;
  canvas.height = PAGE_H * CANVAS_DPR;

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  ctx.scale(CANVAS_DPR, CANVAS_DPR);

  // Crisp paper background
  ctx.fillStyle = '#fafaf9';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  let cursorY: number;
  if (plan.isFirstPage) {
    drawFirstPageHeader(ctx, options);
    cursorY = MARGIN_TOP + FIRST_PAGE_HEADER_H + 14;
  } else {
    drawContinuationHeader(ctx, options);
    cursorY = MARGIN_TOP + CONTINUATION_HEADER_H + 14;
  }

  for (const block of plan.blocks) {
    if (block.kind === 'sectionHeader') {
      // Accent bar + Section label
      drawRoundedRect(ctx, MARGIN_X, cursorY + 2, 4, 15, 2);
      ctx.fillStyle = '#d97706';
      ctx.fill();

      ctx.font = `700 13.5px ${FONT_SANS}`;
      ctx.fillStyle = '#1c1917';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(block.section.label, MARGIN_X + 11, cursorY + 1, CONTENT_W - 14);

      let innerY = cursorY + 22;

      if (block.descLines.length > 0) {
        ctx.font = `400 10.5px ${FONT_SANS}`;
        ctx.fillStyle = '#57534e';
        for (const line of block.descLines) {
          ctx.fillText(line, MARGIN_X + 11, innerY);
          innerY += 14;
        }
        innerY += 4;
      }

      if (block.tipLines.length > 0) {
        const tipBoxH = block.tipLines.length * 13.5 + 10;
        drawRoundedRect(ctx, MARGIN_X, innerY, CONTENT_W, tipBoxH, 5);
        ctx.fillStyle = '#fffbeb';
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `500 10px ${FONT_SANS}`;
        ctx.fillStyle = '#92400e';
        let tipY = innerY + 5;
        for (const line of block.tipLines) {
          ctx.fillText(line, MARGIN_X + 10, tipY);
          tipY += 13.5;
        }
      }

      cursorY += block.height;
    } else {
      block.notes.forEach((note, idx) => {
        const cardX = MARGIN_X + idx * (CARD_W + CARD_GAP_X);
        drawNoteCard(ctx, note, cardX, cursorY, options.notation);
      });
      cursorY += block.height;
    }
  }

  drawFooter(ctx, plan.pageNumber, totalPages);
  return canvas;
}

/**
 * Fallback vector jsPDF renderer used only in headless/jsdom environments
 * where HTML5 2D Canvas is unavailable.
 */
function renderVectorFallbackPdf(
  doc: jsPDF,
  plans: readonly PagePlan[],
  options: PdfExportOptions,
): void {
  const totalPages = plans.length;
  const pxToMm = A4_WIDTH_MM / PAGE_W;

  plans.forEach((plan, pageIdx) => {
    if (pageIdx > 0) {
      doc.addPage('a4', 'portrait');
    }

    let yMm = 12;
    if (plan.isFirstPage) {
      doc.setFillColor(28, 25, 23);
      doc.roundedRect(10, yMm, 190, 30, 2, 2, 'F');
      doc.setTextColor(245, 158, 11);
      doc.setFontSize(8);
      doc.text('SARGAM STUDIO', 14, yMm + 6);

      doc.setTextColor(250, 250, 249);
      doc.setFontSize(14);
      doc.text(options.song.title, 14, yMm + 14);

      doc.setFontSize(9);
      doc.setTextColor(214, 211, 209);
      doc.text(
        `${options.song.artist} | Key: ${options.song.detectedKey} | ${Math.round(options.bpm)} BPM | ${formatFluteLabel(options.fluteProfile)}`,
        14,
        yMm + 21,
      );
      doc.text(
        `${formatFingeringModeLabel(options.fingeringMode)} | ${formatNotationModeLabel(options.notation)} | Closed / Half-hole / Open`,
        14,
        yMm + 27,
      );
      yMm += 36;
    } else {
      doc.setTextColor(28, 25, 23);
      doc.setFontSize(9);
      doc.text(`Sargam Studio - ${options.song.title}`, 10, yMm + 4);
      yMm += 10;
    }

    for (const block of plan.blocks) {
      if (block.kind === 'sectionHeader') {
        doc.setTextColor(28, 25, 23);
        doc.setFontSize(11);
        doc.text(block.section.label, 10, yMm + 4);
        yMm += 7;
        if (block.descLines.length > 0) {
          doc.setFontSize(8);
          doc.setTextColor(87, 83, 78);
          for (const line of block.descLines) {
            doc.text(line, 10, yMm + 3);
            yMm += 4;
          }
        }
        if (block.tipLines.length > 0) {
          doc.setFontSize(8);
          doc.setTextColor(146, 64, 14);
          for (const line of block.tipLines) {
            doc.text(line, 10, yMm + 3);
            yMm += 4;
          }
        }
        yMm += 2;
      } else {
        const cardWMm = CARD_W * pxToMm;
        const cardHMm = CARD_H * pxToMm;
        const gapMm = CARD_GAP_X * pxToMm;

        block.notes.forEach((note, idx) => {
          const xMm = 10 + idx * (cardWMm + gapMm);
          doc.setDrawColor(214, 211, 209);
          doc.roundedRect(xMm, yMm, cardWMm, cardHMm, 1.5, 1.5, 'S');

          doc.setTextColor(28, 25, 23);
          doc.setFontSize(10);
          const fallbackLabel =
            options.notation === 'western' ? note.westernNote : note.englishLabel;
          doc.text(fallbackLabel, xMm + 2.5, yMm + 6.5);

          doc.setFontSize(7);
          doc.setTextColor(146, 64, 14);
          doc.text(formatBeatsBadge(note.event.beats), xMm + cardWMm - 2.5, yMm + 5.5, {
            align: 'right',
          });

          doc.setTextColor(87, 83, 78);
          doc.text(getSecondaryNoteLabel(note, options.notation), xMm + 2.5, yMm + 11.5);

          // Draw 6-hole diagram as vector circles
          const holeY = yMm + 16.5;
          const holeR = 1.1;
          note.bansuri.holes.forEach((state, hIdx) => {
            const extra = hIdx >= 3 ? 1.2 : 0;
            const cx = xMm + 4 + hIdx * 3.6 + extra;
            doc.setDrawColor(41, 37, 36);
            if (state === 1) {
              doc.setFillColor(28, 25, 23);
              doc.circle(cx, holeY, holeR, 'FD');
            } else if (state === 0.5) {
              doc.setFillColor(217, 119, 6);
              doc.circle(cx, holeY, holeR, 'FD');
            } else {
              doc.setFillColor(255, 255, 255);
              doc.circle(cx, holeY, holeR, 'FD');
            }
          });
        });

        yMm += cardHMm + 2.5;
      }
    }

    doc.setFontSize(8);
    doc.setTextColor(120, 113, 108);
    doc.text('sargam-studio-web', 10, A4_HEIGHT_MM - 8);
    doc.text(`Page ${plan.pageNumber} of ${totalPages}`, A4_WIDTH_MM - 10, A4_HEIGHT_MM - 8, {
      align: 'right',
    });
  });
}

async function waitForWebFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts?.ready) {
    return;
  }
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 400)),
    ]);
  } catch {
    // Ignore font readiness errors.
  }
}

export async function buildSargamPdfBlob(
  options: PdfExportOptions,
): Promise<{ blob: Blob; filename: string }> {
  await waitForWebFonts();

  const filename = sanitizePdfFilename(options.song.title, options.song.id);

  // Use a scratch canvas for accurate text measurement when available.
  let measureCtx: CanvasRenderingContext2D | null = null;
  if (typeof document !== 'undefined') {
    try {
      const scratch = document.createElement('canvas');
      measureCtx = scratch.getContext('2d');
    } catch {
      measureCtx = null;
    }
  }

  const measureText = (text: string, fontSizePx: number): number => {
    if (measureCtx) {
      measureCtx.font = `400 ${fontSizePx}px ${FONT_SANS}`;
      return measureCtx.measureText(text).width;
    }
    return text.length * fontSizePx * 0.56;
  };

  const plans = buildPagePlans(options, measureText);
  const totalPages = plans.length;

  let doc: jsPDF | null = null;
  if (measureCtx) {
    const renderedDataUrls: string[] = [];
    for (const plan of plans) {
      const canvas = renderPageToCanvas(plan, totalPages, options);
      if (!canvas) {
        renderedDataUrls.length = 0;
        break;
      }
      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,') || dataUrl.length < 64) {
          renderedDataUrls.length = 0;
          break;
        }
        renderedDataUrls.push(dataUrl);
      } catch {
        renderedDataUrls.length = 0;
        break;
      }
    }

    if (renderedDataUrls.length === plans.length) {
      try {
        const canvasDoc = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
          compress: true,
        });
        renderedDataUrls.forEach((dataUrl, idx) => {
          if (idx > 0) {
            canvasDoc.addPage('a4', 'portrait');
          }
          canvasDoc.addImage(dataUrl, 'PNG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
        });
        doc = canvasDoc;
      } catch {
        // If jsPDF rejects a stubbed PNG in a test environment, fall back cleanly.
        doc = null;
      }
    }
  }

  if (!doc) {
    doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    renderVectorFallbackPdf(doc, plans, options);
  }

  const blob = doc.output('blob');
  return { blob, filename };
}

function isMobileOrTouchBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent ?? '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|CriOS|FxiOS/i.test(ua);
  const isTouchMac =
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1 &&
    /Macintosh/i.test(ua);
  return isMobileUa || isTouchMac;
}

export async function exportSargamPdf(
  options: PdfExportOptions,
): Promise<PdfExportResult> {
  const { blob, filename } = await buildSargamPdfBlob(options);
  const byteLength = blob.size;

  // 1. Mobile Share Sheet first (iOS & Android)
  if (
    isMobileOrTouchBrowser() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    typeof File !== 'undefined'
  ) {
    const pdfFile = new File([blob], filename, { type: 'application/pdf' });
    let canShareFiles = false;
    try {
      canShareFiles = navigator.canShare({ files: [pdfFile] });
    } catch {
      canShareFiles = false;
    }

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [pdfFile],
          title: `${options.song.title} — Sargam Chart`,
          text: `${options.song.title} (${formatFluteLabel(options.fluteProfile)}) — Sargam Studio`,
        });
        return { filename, method: 'share', byteLength };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          // User cancelled the native share sheet; return cleanly without throwing.
          return { filename, method: 'share', byteLength };
        }
        // Other share errors fall through to direct download / preview.
      }
    }
  }

  // 2. Standard direct download via Object URL
  if (
    typeof document !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    if ('download' in anchor) {
      anchor.href = blobUrl;
      anchor.download = filename;
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 10_000);

      return { filename, method: 'download', byteLength };
    }

    // 3. Graceful iOS / WebView preview fallback when programmatic download is unsupported
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(blobUrl, '_blank', 'noopener');
    }
    setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 60_000);

    return { filename, method: 'preview', byteLength };
  }

  return { filename, method: 'preview', byteLength };
}
