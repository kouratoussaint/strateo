// @vitest-environment node
import { describe, expect, it } from 'vitest';
import regularUrl from '../../public/pdf/Inter-Regular.ttf?inline';
import semiboldUrl from '../../public/pdf/Inter-SemiBold.ttf?inline';
import symbolUrl from '../../public/pdf/symbole.png?inline';
import androidRegular from '../../../android/assets/pdf/Inter-Regular.ttf?inline';
import androidSemibold from '../../../android/assets/pdf/Inter-SemiBold.ttf?inline';
import androidSymbol from '../../../android/assets/brand/symbole.png?inline';
import type { AuditDetail, StoredRecommendation } from '../data/audits';
import type { ActionPlan } from '../data/plans';
import { buildReport, reportFileName, type Block, type ReportInput } from './model';
import fontkit from '@pdf-lib/fontkit';
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { fitBox, measure, printable, renderReportPdf, wrap } from './render-pdf';

/** Ressources intégrées par Vite en URL data: (base64). */
const bytesOf = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0));
const assets = { regular: bytesOf(regularUrl), semibold: bytesOf(semiboldUrl), symbol: bytesOf(symbolUrl) };

const rec = (i: number, extra: Partial<StoredRecommendation> = {}): StoredRecommendation => ({
  id: `r${i}`,
  criterionId: 'P01',
  ruleId: 'R1',
  observation: `Constat ${i} : la bio ne précise pas comment commander`,
  action: `Action ${i} : ajouter un lien WhatsApp et les horaires d’ouverture dans la bio`,
  priority: 90 - i,
  priorityLevel: i === 0 ? 'very_high' : 'medium',
  costFcfa: i === 0 ? 0 : null,
  effort: 'low',
  kpi: 'Clics sur le lien',
  basis: 'observation',
  status: i === 0 ? 'accepted' : 'open',
  ...extra,
});

function audit(extra: Partial<AuditDetail> = {}): AuditDetail {
  return {
    id: 'a1',
    workspaceId: 'w1',
    type: 'full',
    platform: 'Instagram',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    status: 'completed',
    completedAt: '2026-12-02T10:00:00Z',
    scoreStatus: 'partial',
    globalScore: 61.25,
    coverage: 52.5,
    frameworkVersion: '1.0.0-draft',
    scoreLevel: 'needs_improvement',
    coverageLevel: 'partial',
    reliability: 0.8,
    weightsSource: 'platform',
    engineVersion: 'strateo-core-0.1.0',
    dimensions: [
      { dimensionId: 'profile', weight: 0.2, excluded: false, score: 70, coverage: 100, evaluatedCount: 4, unavailableCount: 0, notApplicableCount: 0 },
      { dimensionId: 'engagement', weight: 0.2, excluded: false, score: null, coverage: 0, evaluatedCount: 0, unavailableCount: 3, notApplicableCount: 0 },
    ],
    criteria: [
      { criterionId: 'P01', status: 'evaluated', score: 70, method: 'rule', justification: 'Bio présente, sans appel à l’action.', evidenceIds: [] },
      { criterionId: 'P02', status: 'unavailable', score: null, method: 'rule', justification: null, evidenceIds: [] },
      { criterionId: 'P03', status: 'not_applicable', score: null, method: 'rule', justification: null, evidenceIds: [] },
    ],
    recommendations: [rec(0), rec(1)],
    evidence: [
      { id: 'e1', source: 'manual_entry', provenance: 'Profil Instagram relevé le 2 décembre 2026 (saisie)', excerpt: null, confidence: null },
      { id: 'e2', source: 'manual_entry', provenance: 'Profil Instagram relevé le 2 décembre 2026 (saisie)', excerpt: null, confidence: null },
    ],
    ...extra,
  };
}

const plan: ActionPlan = {
  id: 'p1',
  workspaceId: 'w1',
  auditId: 'a1',
  title: 'Plan d’action sur 30 jours',
  horizonDays: 30,
  tasks: [
    { id: 't1', recommendationId: 'r0', title: 'Constat 0', description: 'Ajouter un lien', status: 'done', priorityLevel: 'very_high', dueAt: '2026-12-09T12:00:00Z', completedAt: '2026-12-05T08:00:00Z', version: 2 },
    { id: 't2', recommendationId: null, title: 'Publier trois fois par semaine', description: null, status: 'cancelled', priorityLevel: 'low', dueAt: '2027-01-01T12:00:00Z', completedAt: null, version: 2 },
    { id: 't3', recommendationId: null, title: 'Répondre aux messages sous 24 h', description: null, status: 'todo', priorityLevel: 'medium', dueAt: '2026-12-23T12:00:00Z', completedAt: null, version: 1 },
  ],
};

const input = (extra: Partial<ReportInput> = {}): ReportInput => ({
  audit: audit(),
  plan,
  workspaceName: 'Maison Lysa',
  preparedBy: 'Awa Ouédraogo',
  generatedAt: new Date('2026-12-02T15:30:00Z'),
  timezone: 'Africa/Ouagadougou',
  ...extra,
});

const texts = (blocks: readonly Block[]) =>
  blocks.flatMap((b) =>
    b.kind === 'paragraph' || b.kind === 'subheading'
      ? [b.text]
      : b.kind === 'facts'
        ? b.rows.map(([k, v]) => `${k}: ${v}`)
        : b.kind === 'table'
          ? b.rows.map((r) => r.join(' | '))
          : [b.tag?.text ?? '', b.title, ...b.lines],
  );

async function extractText(bytes: Uint8Array): Promise<{ pages: string[]; title: unknown }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true, useSystemFonts: false });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  const meta = await doc.getMetadata();
  await task.destroy();
  return { pages, title: (meta.info as Record<string, unknown>).Title };
}

describe('contenu du rapport', () => {
  it('synthèse fidèle : score partiel, N/D jamais remplacé par 0, comptes réels', () => {
    const m = buildReport(input());
    expect(m.title).toBe('Rapport d’audit — Audit complet');
    expect(m.meta).toContainEqual(['Préparé par', 'Awa Ouédraogo']);
    expect(m.meta).toContainEqual(['Période analysée', 'du 1 novembre 2026 au 30 novembre 2026']);
    expect(m.meta).toContainEqual(['Rapport généré le', '2 décembre 2026 à 15:30']);
    const synth = texts(m.sections[0]?.blocks ?? []);
    expect(synth[0]).toBe('Stratéo Score : 61 / 100 — À améliorer');
    expect(synth).toContain('Score partiel : moins de 80 % des critères du périmètre ont pu être évalués.');
    expect(synth).toContain('Critères évalués: 1 sur 2 dans le périmètre de l’audit');
    expect(synth).toContain('Engagement | N/D | 0 %');
    const criteria = texts(m.sections[3]?.blocks ?? []);
    expect(criteria.some((t) => t.includes('| N/D |'))).toBe(true);
    expect(criteria.join('\n')).not.toMatch(/(^|[^\d,])0 \/ 100/);
    expect(criteria.join('\n')).toContain('70 / 100');
    expect(criteria.join('\n')).not.toContain('P03');
  });

  it('score non publiable : N/D et raison, jamais de valeur', () => {
    const m = buildReport(input({ audit: audit({ scoreStatus: 'insufficient_coverage', globalScore: null, coverage: 20, reliability: null }) }));
    const synth = texts(m.sections[0]?.blocks ?? []);
    expect(synth.slice(0, 2)).toEqual(['Stratéo Score : N/D', 'Données insuffisantes pour publier un score : moins de 40 % des critères ont pu être évalués.']);
    expect(synth).toContain('Fiabilité indicative: N/D');
  });

  it('recommandations et plan : priorités, coûts, progression réelle', () => {
    const m = buildReport(input());
    const recs = texts(m.sections[1]?.blocks ?? []);
    expect(m.sections[1]?.heading).toBe('Recommandations (2)');
    expect(recs).toContain('Priorité très haute');
    expect(recs).toContain('Retenue dans le plan d’action');
    expect(recs.join('\n')).toContain('Sans coût direct');
    expect(recs.join('\n')).toContain('Coût non estimé');
    const planTexts = texts(m.sections[2]?.blocks ?? []);
    expect(planTexts[0]).toBe('Plan d’action sur 30 jours : 1 tâche terminée sur 2');
    expect(planTexts).toContain('Abandonnée');
    expect(texts(buildReport(input({ plan: null })).sections[2]?.blocks ?? [])).toEqual(['Aucun plan d’action n’a encore été créé pour cet audit.']);
  });

  it('sources dédupliquées, méthode et limites', () => {
    const src = texts(buildReport(input()).sections[4]?.blocks ?? []);
    expect(src.filter((t) => t.startsWith('•'))).toHaveLength(1);
    expect(src.join('\n')).toContain('sans intelligence artificielle');
    expect(src.join('\n')).toContain('ne garantissent ni ventes ni résultats');
  });

  it('nom de fichier sûr', () => {
    expect(reportFileName('Maison Lysa — Ouaga', '2026-11-30')).toBe('strateo-rapport-maison-lysa-ouaga-2026-11-30.pdf');
    expect(reportFileName('漢字', '2026-11-30')).toBe('strateo-rapport-espace-2026-11-30.pdf');
  });

  it('caractères non dessinables remplacés, contrôles retirés', () => {
    const supported = new Set([...'Pagnes à '].map((c) => c.codePointAt(0) ?? 0));
    expect(printable('Pagnes 🌸\tà', supported)).toBe('Pagnes □ à');
  });
});

describe('PDF', () => {
  it('découpe des lignes : largeur respectée, mots trop longs coupés, espaces insécables conservées', async () => {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(assets.regular, { subset: true });
    const lines = wrap(`Prix\u00a0: 5\u202f000\u00a0FCFA ${'m'.repeat(120)} fin\nsuite`, font, 10, 120);
    for (const l of lines) {
      expect(measure(font, l, 10)).toBeLessThanOrEqual(120);
      // Le crénage réel ne dépasse jamais la mesure par avances (marge d'un demi-point).
      expect(font.widthOfTextAtSize(l, 10)).toBeLessThanOrEqual(120.5);
    }
    expect(lines[0]).toBe('Prix\u00a0: 5\u202f000\u00a0FCFA');
    expect(lines.length).toBeGreaterThan(4);
    expect(lines.join('').replace(/[^m]/g, '')).toHaveLength(120);
    expect(lines.at(-1)).toBe('suite');
  });

  it('logos du client et du préparateur sur la première page ; logo illisible ignoré (ADR-0033)', async () => {
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
      (c) => c.charCodeAt(0),
    );
    const images = async (bytes: Uint8Array) => {
      const doc = await PDFDocument.load(bytes);
      const xobjects = doc.getPage(0).node.Resources()?.lookup(PDFName.of('XObject'), PDFDict);
      return xobjects ? xobjects.keys().length : 0;
    };
    const data = input();
    const withLogos = await renderReportPdf(buildReport(data), { ...assets, clientLogo: png, preparerLogo: png }, data.generatedAt);
    expect(await images(withLogos)).toBe(3);
    const broken = await renderReportPdf(buildReport(data), { ...assets, clientLogo: Uint8Array.of(1, 2, 3) }, data.generatedAt);
    expect(await images(broken)).toBe(1);
    expect(await images(await renderReportPdf(buildReport(data), assets, data.generatedAt))).toBe(1);
  }, 30_000);

  it('logo contenu dans son cadre, proportions conservées', () => {
    expect(fitBox(400, 100, 200, 60)).toEqual({ width: 200, height: 50 });
    expect(fitBox(100, 400, 200, 60)).toEqual({ width: 15, height: 60 });
  });

  it('polices et symbole identiques sur le Web et Android (mêmes rapports)', () => {
    expect(bytesOf(androidRegular)).toEqual(assets.regular);
    expect(bytesOf(androidSemibold)).toEqual(assets.semibold);
    expect(bytesOf(androidSymbol)).toEqual(assets.symbol);
    expect(assets.regular.length).toBeGreaterThan(50_000);
  });

  it('rendu réel : texte extractible, pagination, métadonnées, moins de 5 s', async () => {
    const many = Array.from({ length: 24 }, (_, i) => rec(i));
    const big = input({ audit: audit({ recommendations: many }), preparedBy: 'Awa 🌸' });
    const t0 = performance.now();
    const bytes = await renderReportPdf(buildReport(big), assets, big.generatedAt);
    const elapsed = performance.now() - t0;
    console.info(`Rapport PDF (Web) : ${Math.round(elapsed)} ms`);
    expect(elapsed).toBeLessThan(5000);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');

    const { pages, title } = await extractText(bytes);
    expect(pages.length).toBeGreaterThanOrEqual(3);
    expect(title).toBe('Rapport d’audit — Audit complet — Maison Lysa');
    const all = pages.join('\n');
    for (const s of ['Stratéo', 'Maison Lysa', 'Synthèse', 'Recommandations (24)', 'Plan d’action', 'Critères analysés', 'N/D', 'Awa □']) {
      expect(all.replace(/\s+/g, ' ')).toContain(s);
    }
    pages.forEach((p, i) => expect(p).toContain(`Page ${i + 1} / ${pages.length}`));
    expect(bytes.byteLength).toBeLessThan(400_000);
  }, 30_000);
});
