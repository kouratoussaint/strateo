import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';
import tokens from '../../../../design/tokens.json';
import type { Block, ReportModel, Tone } from './model';

export type ReportAssets = {
  /** Inter 400 et 600, instances statiques (scripts/pdf/generer_polices_pdf.py). */
  readonly regular: Uint8Array;
  readonly semibold: Uint8Array;
  /** Symbole Stratéo validé, rendu PNG (scripts/logo/generer_icones.py). */
  readonly symbol: Uint8Array;
  /** Logo du client (kit de marque, PNG réduit, ADR-0033), facultatif. */
  readonly clientLogo?: Uint8Array | null;
  /** Logo du préparateur du rapport (SMM, agence), facultatif. */
  readonly preparerLogo?: Uint8Array | null;
};

/** Logo facultatif : une image illisible est ignorée (le rapport reste générable). */
async function embedLogo(doc: PDFDocument, bytes: Uint8Array | null | undefined): Promise<PDFImage | null> {
  if (!bytes) return null;
  try {
    return await doc.embedPng(bytes);
  } catch {
    return null;
  }
}

/** Dimensions d'une image contenue dans un cadre (proportions conservées, jamais agrandie au-delà du cadre). */
export function fitBox(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  const scale = Math.min(maxW / width, maxH / height);
  return { width: width * scale, height: height * scale };
}

const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const light = tokens.colors.light;
const acc = tokens.colors.accessible.light;
const C = {
  text: hex(light.text),
  muted: hex(acc.secondaryText),
  primary: hex(acc.primaryText),
  border: hex(light.border),
  zebra: hex(light.background),
  tone: {
    danger: hex(acc.errorText),
    warning: hex(acc.warningText),
    info: hex(acc.infoText),
    success: hex(acc.successText),
    neutral: hex(acc.secondaryText),
  } satisfies Record<Tone, RGB>,
};

// A4 en points.
const W = 595.28;
const H = 841.89;
const M = 50;
const CONTENT = W - 2 * M;
const FOOTER_Y = 28;
const BOTTOM = 56;

type Style = { font: PDFFont; size: number; color: RGB; lead: number };

/** Remplace ce que la police ne sait pas dessiner (émojis, autres écritures) par □ et retire les caractères de contrôle. */
export function printable(text: string, supported: ReadonlySet<number>): string {
  let out = '';
  for (const ch of text.replace(/\r\n?/g, '\n')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (ch === '\n') out += ch;
    else if (cp < 0x20 || (cp >= 0x7f && cp < 0xa0)) out += ' ';
    else if (/\p{M}/u.test(ch) && supported.has(cp)) out += ch;
    else out += supported.has(cp) ? ch : '□';
  }
  return out;
}

const advanceCache = new WeakMap<PDFFont, Map<string, number>>();

/**
 * Largeur d'un texte par somme des avances des caractères (mises en cache) : la mise en forme complète de
 * fontkit à chaque essai de coupure rendait la génération lente. Le crénage, ignoré ici, ne fait que resserrer.
 */
export function measure(font: PDFFont, text: string, size: number): number {
  let cache = advanceCache.get(font);
  if (!cache) {
    cache = new Map();
    advanceCache.set(font, cache);
  }
  let total = 0;
  for (const ch of text) {
    let w = cache.get(ch);
    if (w === undefined) {
      w = font.widthOfTextAtSize(ch, 1000);
      cache.set(ch, w);
    }
    total += w;
  }
  return (total * size) / 1000;
}

/** Découpe en lignes tenant dans `width` ; les mots trop longs sont coupés. Espaces insécables respectées. */
export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  const fits = (t: string) => measure(font, t, size) <= width;
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/ +/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (fits(candidate)) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      let rest = word;
      while (!fits(rest)) {
        let cut = rest.length - 1;
        while (cut > 1 && !fits(rest.slice(0, cut))) cut -= 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

class Layout {
  page!: PDFPage;
  y = 0;
  readonly pages: PDFPage[] = [];

  constructor(
    private readonly doc: PDFDocument,
    private readonly supported: ReadonlySet<number>,
  ) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([W, H]);
    this.pages.push(this.page);
    this.y = H - M;
  }

  /** Garantit `h` points disponibles, sinon page suivante. */
  ensure(h: number) {
    if (this.y - h < BOTTOM) this.newPage();
  }

  lines(text: string, s: Style, width: number): string[] {
    return wrap(printable(text, this.supported), s.font, s.size, width);
  }

  text(text: string, s: Style, opts: { x?: number; width?: number; gapAfter?: number } = {}) {
    const x = opts.x ?? M;
    for (const line of this.lines(text, s, opts.width ?? CONTENT - (x - M))) {
      this.ensure(s.lead);
      this.y -= s.lead;
      this.page.drawText(line, { x, y: this.y + (s.lead - s.size) / 2 + 1, size: s.size, font: s.font, color: s.color });
    }
    this.y -= opts.gapAfter ?? 0;
  }

  rule(color: RGB = C.border, thickness = 0.75) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness, color });
  }
}

/** Génère le PDF du rapport (A4, polices intégrées et sous-ensemblées, pages numérotées). */
export async function renderReportPdf(model: ReportModel, assets: ReportAssets, generatedAt: Date): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(assets.regular, { subset: true });
  const semibold = await doc.embedFont(assets.semibold, { subset: true });
  const symbol: PDFImage = await doc.embedPng(assets.symbol);
  const supported = new Set([...regular.getCharacterSet()].filter((cp) => semibold.getCharacterSet().includes(cp)));

  doc.setTitle(`${model.title} — ${model.subtitle}`, { showInWindowTitleBar: true });
  doc.setAuthor('Stratéo');
  doc.setSubject('Rapport d’audit Stratéo Core');
  doc.setCreator('Stratéo');
  doc.setProducer('Stratéo (pdf-lib)');
  doc.setLanguage('fr-FR');
  doc.setCreationDate(generatedAt);
  doc.setModificationDate(generatedAt);

  const body: Style = { font: regular, size: 10, color: C.text, lead: 14 };
  const muted: Style = { ...body, color: C.muted };
  const strong: Style = { ...body, font: semibold, size: 11, lead: 16 };
  const small: Style = { font: regular, size: 8, color: C.muted, lead: 10 };
  const L = new Layout(doc, supported);

  // En-tête : symbole validé (non retouché) et nom de la marque, comme l'en-tête de l'application ; à droite, le logo
  // du préparateur du rapport s'il en a un (ADR-0033).
  const symbolH = 34;
  const symbolW = (symbol.width / symbol.height) * symbolH;
  L.page.drawImage(symbol, { x: M, y: L.y - symbolH, width: symbolW, height: symbolH });
  L.page.drawText('Stratéo', { x: M + symbolW + 10, y: L.y - symbolH / 2 - 6, size: 18, font: semibold, color: C.text });
  const preparerLogo = await embedLogo(doc, assets.preparerLogo);
  if (preparerLogo) {
    const box = fitBox(preparerLogo.width, preparerLogo.height, 150, symbolH);
    L.page.drawImage(preparerLogo, { x: W - M - box.width, y: L.y - symbolH + (symbolH - box.height) / 2, ...box });
  }
  L.y -= symbolH + 22;
  // Logo du client au-dessus du titre (kit de marque).
  const clientLogo = await embedLogo(doc, assets.clientLogo);
  if (clientLogo) {
    const box = fitBox(clientLogo.width, clientLogo.height, 200, 60);
    L.page.drawImage(clientLogo, { x: M, y: L.y - box.height, ...box });
    L.y -= box.height + 16;
  }
  L.text(model.title, { font: semibold, size: 20, color: C.text, lead: 26 });
  L.text(model.subtitle, { font: regular, size: 13, color: C.muted, lead: 18 }, { gapAfter: 10 });
  drawFacts(L, model.meta, body, muted);
  L.y -= 6;

  for (const section of model.sections) {
    L.ensure(60);
    L.y -= 14;
    L.text(section.heading, { font: semibold, size: 14, color: C.primary, lead: 20 });
    L.y -= 2;
    L.rule(C.primary, 1);
    L.y -= 8;
    for (const block of section.blocks) drawBlock(L, block, { body, muted, strong, semibold });
  }

  // Pied de page sur chaque page : contexte et numéro.
  const total = L.pages.length;
  L.pages.forEach((page, i) => {
    const label = `Page ${i + 1} / ${total}`;
    const footer = wrap(printable(model.footer, supported), regular, small.size, CONTENT - 70)[0] ?? '';
    page.drawLine({ start: { x: M, y: FOOTER_Y + 12 }, end: { x: W - M, y: FOOTER_Y + 12 }, thickness: 0.5, color: C.border });
    page.drawText(footer, { x: M, y: FOOTER_Y, size: small.size, font: regular, color: C.muted });
    page.drawText(label, { x: W - M - measure(regular, label, small.size), y: FOOTER_Y, size: small.size, font: regular, color: C.muted });
  });

  return doc.save({ useObjectStreams: true });
}

function drawFacts(L: Layout, rows: readonly (readonly [string, string])[], body: Style, muted: Style) {
  const labelW = 130;
  for (const [label, value] of rows) {
    const valueLines = L.lines(value, body, CONTENT - labelW);
    L.ensure(body.lead * valueLines.length);
    const top = L.y;
    L.text(label, muted, { width: labelW - 8 });
    const afterLabel = L.y;
    L.y = top;
    L.text(value, body, { x: M + labelW, width: CONTENT - labelW });
    L.y = Math.min(L.y, afterLabel) - 2;
  }
}

function drawBlock(L: Layout, block: Block, s: { body: Style; muted: Style; strong: Style; semibold: PDFFont }) {
  switch (block.kind) {
    case 'paragraph':
      L.text(block.text, block.tone === 'muted' ? s.muted : block.tone === 'strong' ? s.strong : s.body, { gapAfter: 6 });
      return;
    case 'facts':
      drawFacts(L, block.rows, s.body, s.muted);
      L.y -= 6;
      return;
    case 'subheading':
      L.ensure(40);
      L.y -= 4;
      L.text(block.text, { ...s.strong, size: 11.5 }, { gapAfter: 4 });
      return;
    case 'item': {
      const tagStyle: Style = { font: s.semibold, size: 8.5, color: block.tag ? C.tone[block.tag.tone] : C.muted, lead: 12 };
      const titleStyle: Style = { ...s.body, font: s.semibold, size: 10.5, lead: 15 };
      // Un élément court reste sur une seule page ; un élément long commence au moins par son titre.
      const titleH = titleStyle.lead * L.lines(block.title, titleStyle, CONTENT - 12).length;
      const linesH = block.lines.reduce((h, line) => h + s.body.lead * (line ? L.lines(line, s.body, CONTENT - 12).length : 0), 0);
      const full = (block.tag ? tagStyle.lead : 0) + titleH + linesH;
      L.ensure((full <= 220 ? full : (block.tag ? tagStyle.lead : 0) + Math.min(titleH, 2 * titleStyle.lead)) + 4);
      const top = L.y;
      const startPage = L.page;
      if (block.tag) L.text(block.tag.text.toUpperCase(), tagStyle, { x: M + 12 });
      L.text(block.title, titleStyle, { x: M + 12, width: CONTENT - 12 });
      for (const line of block.lines) if (line) L.text(line, s.body, { x: M + 12, width: CONTENT - 12 });
      // Filet vertical coloré : repère visuel, l'étiquette textuelle porte l'information.
      if (L.page === startPage && L.y < top) {
        L.page.drawRectangle({ x: M, y: L.y, width: 3, height: top - L.y, color: block.tag ? C.tone[block.tag.tone] : C.border });
      }
      L.y -= 10;
      return;
    }
    case 'table':
      drawTable(L, block, s.body, s.semibold);
      return;
  }
}

function drawTable(L: Layout, t: Extract<Block, { kind: 'table' }>, body: Style, semibold: PDFFont) {
  const pad = 5;
  const widths = t.widths.map((w) => w * CONTENT);
  const head: Style = { ...body, font: semibold, size: 9, lead: 12 };
  const cell: Style = { ...body, size: 9, lead: 12 };
  const rowLines = (row: readonly string[], st: Style) => row.map((v, i) => L.lines(v, st, (widths[i] ?? 0) - 2 * pad));
  const drawRow = (row: readonly string[], st: Style, zebra: boolean) => {
    const cells = rowLines(row, st);
    const h = Math.max(...cells.map((c) => c.length)) * st.lead + 2 * pad;
    if (zebra) L.page.drawRectangle({ x: M, y: L.y - h, width: CONTENT, height: h, color: C.zebra });
    let x = M;
    cells.forEach((lines, i) => {
      lines.forEach((line, j) => {
        L.page.drawText(line, { x: x + pad, y: L.y - pad - (j + 1) * st.lead + 3, size: st.size, font: st.font, color: st.color });
      });
      x += widths[i] ?? 0;
    });
    L.y -= h;
    L.rule();
  };
  const header = () => {
    const h = Math.max(...rowLines(t.columns, head).map((c) => c.length)) * head.lead + 2 * pad;
    L.ensure(h + 30);
    L.rule();
    drawRow(t.columns, head, true);
  };
  header();
  t.rows.forEach((row) => {
    const h = Math.max(...rowLines(row, cell).map((c) => c.length)) * cell.lead + 2 * pad;
    if (L.y - h < BOTTOM) {
      L.newPage();
      header();
    }
    drawRow(row, cell, false);
  });
  L.y -= 10;
}
