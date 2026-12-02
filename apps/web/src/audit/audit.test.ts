import { CORE_SCORING, runCoreAudit } from '@strateo/audit-engine';
import { describe, expect, it } from 'vitest';
import { describeReason, justificationOf } from './describe';
import { applyPdfTexts, emptyDraft, emptyPost, OBJECTIVE_TYPES, TEXT_TYPES, toAuditData, undatedPosts, validateDraft, type AuditDraft, type ImageDraft } from './draft';
import { FRAMEWORK } from './framework';
import { parseFrenchNumber } from './numbers';
import { toSavePayload } from './payload';
import { addDays, offsetMinutesAt, todayIn, zonedToUtcMs } from './time';

let n = 0;
const ctx = (timezone = 'Africa/Ouagadougou') => ({
  sector: 'mode',
  timezone,
  newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  nowIso: '2026-12-02T10:00:00.000Z',
});

function draft(patch: Partial<AuditDraft> = {}): AuditDraft {
  return { ...emptyDraft({ type: 'full', platform: 'Instagram', periodStart: '2026-11-01', periodEnd: '2026-11-30' }), attested: true, ...patch };
}

describe('nombres et dates', () => {
  it('lit les nombres saisis en français ; vide = non relevé', () => {
    expect(parseFrenchNumber('1 500')).toBe(1500);
    expect(parseFrenchNumber('1 234 567')).toBe(1234567);
    expect(parseFrenchNumber('12,5')).toBe(12.5);
    expect(parseFrenchNumber('  ')).toBeUndefined();
    expect(parseFrenchNumber('-3')).toBeNaN();
    expect(parseFrenchNumber('douze')).toBeNaN();
  });

  it('convertit l’heure locale d’un fuseau en instant UTC, changements d’heure compris', () => {
    expect(zonedToUtcMs('2026-11-15', '18:30', 'Africa/Ouagadougou')).toBe(Date.UTC(2026, 10, 15, 18, 30));
    expect(zonedToUtcMs('2026-07-01', '12:00', 'Europe/Paris')).toBe(Date.UTC(2026, 6, 1, 10, 0));
    expect(zonedToUtcMs('2026-01-15', '12:00', 'Europe/Paris')).toBe(Date.UTC(2026, 0, 15, 11, 0));
    expect(zonedToUtcMs('2026-02-30', '12:00', 'Africa/Dakar')).toBeNull();
    expect(zonedToUtcMs('2026-11-15', '25:00', 'Africa/Dakar')).toBeNull();
    expect(zonedToUtcMs('2026-11-15', '', 'Africa/Dakar')).toBe(Date.UTC(2026, 10, 15, 12, 0));
    expect(offsetMinutesAt('America/Toronto', Date.UTC(2026, 0, 15))).toBe(-300);
    expect(todayIn('Africa/Abidjan', Date.UTC(2026, 11, 2, 23, 30))).toBe('2026-12-02');
    expect(addDays('2026-12-02', -29)).toBe('2026-11-03');
  });
});

describe('saisie → données du moteur', () => {
  it('champ vide = non relevé (N/D), absence cochée = relevé vide, présence à trois états', () => {
    const base = draft();
    const d = draft({
      profile: {
        ...base.profile,
        text: { ...base.profile.text, name: { value: ' Maison Lysa ', absent: false }, bio: { value: '', absent: true } },
        flags: { ...base.profile.flags, photoPresent: 'yes', reviewsPresent: 'no' },
      },
    });
    const { data, sources } = toAuditData(d, ctx());
    expect(data.profile).toMatchObject({ name: 'Maison Lysa', bio: null, photoPresent: true, reviewsPresent: false, source: 'manual_entry' });
    expect(data.profile).not.toHaveProperty('category');
    expect(data.profile).not.toHaveProperty('coverPresent');
    expect(data.account).toBeUndefined();
    expect(data.posts).toBeUndefined();
    expect(sources).toHaveLength(1);
    expect(sources[0]?.evidenceId).toBe(data.profile?.id);
    expect(data.sector).toBe('mode');
    expect(data.utcOffsetMinutes).toBe(0);
  });

  it('statistiques et publications : nombres lus, N/D omis, dates dans le fuseau de l’espace', () => {
    const d = draft({
      account: { enabled: true, source: 'export', followersStart: '1 000', followersEnd: '1 250', reach: '', interactions: '320' },
      posts: {
        enabled: true,
        source: 'manual_entry',
        complete: true,
        items: [{ ...emptyPost('p1'), date: '2026-11-10', time: '19:00', format: 'reel', caption: ' Nouveau pagne ', reactions: '45', comments: '' }],
      },
    });
    const { data, sources } = toAuditData(d, ctx('Europe/Paris'));
    expect(data.account).toMatchObject({ followersStart: 1000, followersEnd: 1250, interactions: 320, source: 'export' });
    expect(data.account).not.toHaveProperty('reach');
    expect(data.posts?.complete).toBe(true);
    expect(data.posts?.items[0]).toEqual({ id: 'p1', publishedAtMs: Date.UTC(2026, 10, 10, 18, 0), format: 'reel', caption: 'Nouveau pagne', metrics: { reactions: 45 } });
    expect(data.utcOffsetMinutes).toBe(60);
    expect(sources.map((s) => s.kind)).toEqual(['manual_entry', 'import', 'manual_entry']);
  });

  it('contrôles : période, nombres, dates hors période, données minimales, attestation', () => {
    const issues = validateDraft({
      ...draft({ attested: false, periodStart: '2026-11-30', periodEnd: '2026-11-01' }),
      profile: { ...draft().profile, enabled: false },
      account: { ...draft().account, enabled: true, reach: 'beaucoup' },
      posts: { enabled: true, source: 'manual_entry', complete: false, items: [{ ...emptyPost('x'), date: '2026-12-15', saves: '-1' }] },
    });
    expect(issues.map((i) => i.field)).toEqual(['period', 'account.reach', 'posts.0.date', 'posts.0.saves', 'attested']);
    expect(validateDraft(draft())).toEqual([]);
    expect(validateDraft({ ...draft(), profile: { ...draft().profile, enabled: false } }).map((i) => i.field)).toEqual(['data']);
  });
});

describe('visuels publiés et kit de marque (ADR-0035)', () => {
  const image = (i: number, extra: Partial<ImageDraft> = {}): ImageDraft => ({
    key: `v${i}`,
    name: `visuel-${i}.jpg`,
    sha256: String(i).repeat(64).slice(0, 64),
    width: 1080,
    height: 1080,
    brandCoverage: 80,
    darkClipping: 0,
    lightClipping: 0,
    formats: [{ platform: 'Instagram', meetsRecommendedSize: true }],
    ...extra,
  });

  it('visuels → mesures du moteur (capture par prudence), kit de marque → couleurs et polices ; critères visuels notés', () => {
    const d = draft({
      type: 'visual',
      profile: { ...emptyDraft({ type: 'visual', platform: '', periodStart: '', periodEnd: '' }).profile, enabled: false },
      images: { enabled: true, items: [image(1), image(2, { brandCoverage: 60, width: 500, height: 500 })] },
    });
    const { data, sources } = toAuditData(d, { ...ctx(), brand: { name: 'Maison Lysa', colors: ['#041B3D'], fonts: [] } });
    expect(data.images).toHaveLength(2);
    expect(data.images?.[0]).toMatchObject({ source: 'screenshot', brandCoverage: 80, formats: [{ platform: 'Instagram', meetsRecommendedSize: true }] });
    expect(data.brand).toMatchObject({ source: 'manual_entry', name: 'Maison Lysa', colors: ['#041B3D'] });
    // Liste de polices vide : non renseignée (N/D), jamais « absente ».
    expect(data.brand?.fonts).toBeUndefined();
    expect(sources.filter((s) => s.kind === 'import' && s.provenance.startsWith('Visuel « visuel-1.jpg », 1080 × 1080 px'))).toHaveLength(1);
    expect(sources.every((s) => !/[0-9a-f]{64}/.test(s.provenance))).toBe(true);

    const result = runCoreAudit(FRAMEWORK, data);
    const status = (id: string) => result.criteria.find((c) => c.criterionId === id);
    expect(status('VISUAL_009')).toMatchObject({ status: 'evaluated', score: 100 });
    expect(status('VISUAL_001')).toMatchObject({ status: 'evaluated', score: 75 });
    expect(status('VISUAL_003')?.status).toBe('evaluated');
  });

  it('zones de texte indiquées (ADR-0043) : contraste mesuré → VISUAL_007 noté ; uniformes ignorées ; rien hors périmètre', () => {
    const z = (key: string, ratio: number, separable = true) => ({ key, x: 10, y: 20, width: 300, height: 80, ratio, separable });
    const d = draft({
      type: 'visual',
      profile: { ...draft().profile, enabled: false },
      images: { enabled: true, items: [image(1, { textRegions: [z('a', 7.1), z('b', 3.2)] }), image(2, { textRegions: [z('c', 1, false)] }), image(3)] },
    });
    const { data, sources } = toAuditData(d, ctx());
    expect(data.textRegions).toHaveLength(3);
    expect(data.textRegions?.[1]).toMatchObject({ source: 'screenshot', ratio: 3.2, separable: true });
    expect(sources.map((s) => s.provenance)).toContain(
      'Zone de texte 2 du visuel « visuel-1.jpg » (300 × 80 px à 10, 20), contraste mesuré sur l’appareil',
    );
    const result = runCoreAudit(FRAMEWORK, data);
    // 1 zone mesurable sur 2 sous 4,5:1 (50 %) : palier 50.
    expect(result.criteria.find((c) => c.criterionId === 'VISUAL_007')).toMatchObject({ status: 'evaluated', score: 50 });

    expect(toAuditData(draft({ type: 'visual', profile: { ...draft().profile, enabled: false }, images: { enabled: true, items: [image(1)] } }), ctx()).data.textRegions).toBeUndefined();
    expect(toAuditData(draft({ type: 'text', images: { enabled: true, items: [image(1, { textRegions: [z('a', 2)] })] } }), ctx()).data.textRegions).toBeUndefined();
  });

  it('kit vide ou absent : aucun contexte de marque ; visuels ignorés hors périmètre visuel ; visuels seuls suffisent', () => {
    const empty = toAuditData(draft(), { ...ctx(), brand: { name: null, colors: [], fonts: [] } });
    expect(empty.data.brand).toBeUndefined();
    // Nom de marque saisi seul (ADR-0054) : comparé au nom du profil ; sans nom saisi, aucune comparaison.
    const named = toAuditData(draft(), { ...ctx(), brand: { name: 'Maison Lysa', colors: [], fonts: [] } });
    expect(named.data.brand).toMatchObject({ name: 'Maison Lysa' });
    expect(named.data.brand?.colors).toBeUndefined();
    const unnamed = toAuditData(draft(), { ...ctx(), brand: { name: null, colors: ['#041B3D'], fonts: [] } });
    expect(unnamed.data.brand?.name).toBeUndefined();
    const textOnly = toAuditData(draft({ type: 'text', images: { enabled: true, items: [image(1)] } }), ctx());
    expect(textOnly.data.images).toBeUndefined();
    const onlyImages = draft({
      type: 'visual',
      profile: { ...draft().profile, enabled: false },
      images: { enabled: true, items: [image(1)] },
    });
    expect(validateDraft(onlyImages)).toEqual([]);
  });
});

describe('textes d’un PDF (ADR-0036)', () => {
  const sha = 'abcdef0123456789'.repeat(4);

  it('bio et légendes versées dans la saisie : source « saisie », provenance avec le fichier, mesures N/D', () => {
    const start = draft({ profile: { ...draft().profile, source: 'screenshot' } });
    let k = 0;
    const d = applyPdfTexts(
      start,
      { bio: '  Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !  ', captions: [{ text: 'Nouvelle collection #wax', date: '2026-11-03' }, { text: '   ', date: '' }, { text: 'Livraison offerte', date: '' }], fileName: 'plaquette.pdf', sha256: sha },
      () => `pdf-${++k}`,
    );
    expect(d.profile.source).toBe('manual_entry');
    expect(d.profile.text.bio).toEqual({ value: 'Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !', absent: false });
    expect(d.profile.importLabel).toBe('bio tirée du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345');
    expect(d.posts).toMatchObject({ enabled: true, source: 'manual_entry', importLabel: 'légendes tirées du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345' });
    expect(d.posts.items.map((p) => [p.key, p.caption, p.format, p.date, p.reach])).toEqual([
      ['pdf-1', 'Nouvelle collection #wax', 'other', '2026-11-03', ''],
      ['pdf-2', 'Livraison offerte', 'other', '', ''],
    ]);
    // Sans date, une publication n'est pas analysée : signalée à la vérification.
    expect(undatedPosts(d)).toBe(1);

    const { data, sources } = toAuditData(d, ctx());
    expect(data.profile?.bio).toBe('Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !');
    expect(data.posts?.items.map((p) => p.caption)).toEqual(['Nouvelle collection #wax', 'Livraison offerte']);
    expect(data.posts?.items[0]?.metrics ?? {}).toEqual({});
    expect(data.posts?.items[1]?.publishedAtMs ?? null).toBeNull();
    const provenances = sources.map((s) => s.provenance);
    expect(provenances).toContain('Profil Instagram relevé le 2026-12-02 (saisie ; bio tirée du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345)');
    expect(provenances).toContain(
      '2 publication(s) Instagram, échantillon de la période (légendes tirées du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345)',
    );
    expect(sources.every((s) => s.evidenceSource === 'manual_entry')).toBe(true);
    const result = runCoreAudit(FRAMEWORK, data);
    // Légende datée analysée : mot-dièse présent dans la seule publication de la période → SEO_004 noté.
    expect(result.criteria.find((c) => c.criterionId === 'SEO_004')).toMatchObject({ status: 'evaluated', score: 75 });
  });

  it('publications importées d’un export puis complétées par un PDF : trace des deux fichiers ; rien retenu : rien ne change', () => {
    const start = draft({
      posts: { enabled: true, source: 'export', complete: true, items: [{ ...emptyPost('a'), date: '2026-11-03' }], importLabel: 'export « pubs.csv », empreinte SHA-256 0123456789ab' },
    });
    const d = applyPdfTexts(start, { bio: null, captions: [{ text: 'Promo', date: '' }], fileName: 'p.pdf', sha256: sha }, () => 'pdf-x');
    expect(d.posts.source).toBe('manual_entry');
    expect(d.posts.importLabel).toBe(
      'export « pubs.csv », empreinte SHA-256 0123456789ab, puis modifié à la saisie ; légendes tirées du PDF « p.pdf », empreinte SHA-256 abcdef012345',
    );
    expect(d.posts.items).toHaveLength(2);
    expect(d.profile.importLabel).toBeUndefined();
    expect(applyPdfTexts(start, { bio: '  ', captions: [{ text: ' ', date: '2026-11-04' }], fileName: 'p.pdf', sha256: sha }, () => 'x')).toBe(start);
    expect([...TEXT_TYPES].sort()).toEqual(['full', 'profile', 'prospect', 'text']);
  });
});

describe('objectifs chiffrés', () => {
  // 8 publications datées (liste complète) sur novembre ; statistiques du compte de la période.
  const withData = (objectives: Partial<AuditDraft['objectives']>): AuditDraft =>
    draft({
      account: { enabled: true, source: 'manual_entry', followersStart: '1 000', followersEnd: '1 250', reach: '10 000', interactions: '320' },
      posts: {
        enabled: true,
        source: 'manual_entry',
        complete: true,
        items: [2, 5, 9, 12, 16, 19, 23, 26].map((day, i) => ({ ...emptyPost(`p${i}`), date: `2026-11-${String(day).padStart(2, '0')}`, time: '18:00' })),
      },
      objectives: { postsPerWeek: '', engagementRateReach: '', engagementRateFollowers: '', none: false, ...objectives },
    });
  const scores = (d: AuditDraft) => {
    const result = runCoreAudit(FRAMEWORK, toAuditData(d, ctx()).data);
    const of = (id: string) => result.criteria.find((c) => c.criterionId === id);
    return { regularity001: of('REGULARITY_001'), regularity010: of('REGULARITY_010'), engagement001: of('ENGAGEMENT_001') };
  };

  it('objectifs déclarés : fréquence et engagement rapportés à l’objectif, objectifs définis', () => {
    const d = withData({ postsPerWeek: '2', engagementRateReach: '4' });
    const { data, sources } = toAuditData(d, ctx());
    expect(data.objectives).toMatchObject({ source: 'manual_entry', postsPerWeek: 2, engagementRateReach: 4 });
    expect(data.objectives).not.toHaveProperty('engagementRateFollowers');
    expect(sources.map((x) => x.provenance)).toContain('Objectifs chiffrés déclarés à la saisie');
    const s = scores(d);
    // 8 publications en 30 jours ≈ 1,87 par semaine, soit 93 % de l'objectif ; engagement 3,2 % pour 4 % visés (80 %).
    expect(s.regularity001).toMatchObject({ status: 'evaluated', score: 75 });
    expect(s.engagement001).toMatchObject({ status: 'evaluated', score: 75 });
    expect(s.regularity010).toMatchObject({ status: 'evaluated', score: 100 });
  });

  it('« aucun objectif » est un constat (0) ; champs vides : non renseignés (N/D) ; hors périmètre : ignorés', () => {
    const none = scores(withData({ none: true, postsPerWeek: '2' }));
    expect(none.regularity010).toMatchObject({ status: 'evaluated', score: 0 });
    expect(none.regularity001?.status).toBe('unavailable');
    const empty = withData({});
    expect(toAuditData(empty, ctx()).data.objectives).toBeUndefined();
    expect(scores(empty).regularity010?.status).toBe('unavailable');
    expect(toAuditData({ ...withData({ postsPerWeek: '2' }), type: 'text' }, ctx()).data.objectives).toBeUndefined();
    expect([...OBJECTIVE_TYPES].sort()).toEqual(['full', 'performance', 'prospect']);
  });

  it('contrôles : objectif supérieur à 0, 100 publications par semaine au plus', () => {
    const fields = (d: AuditDraft) => validateDraft(d).map((i) => i.field).filter((f) => f.startsWith('objectives.'));
    expect(fields(withData({ postsPerWeek: '0', engagementRateReach: 'beaucoup', engagementRateFollowers: '2,5' }))).toEqual([
      'objectives.postsPerWeek',
      'objectives.engagementRateReach',
    ]);
    expect(fields(withData({ postsPerWeek: '150' }))).toEqual(['objectives.postsPerWeek']);
    expect(fields(withData({ postsPerWeek: '0', none: true }))).toEqual([]);
  });
});

describe('analyse puis enregistrement', () => {
  it('produit une charge utile cohérente avec la base (N/D sans note, preuves de l’audit)', () => {
    const base = draft();
    const d = draft({
      profile: {
        ...base.profile,
        text: {
          ...base.profile.text,
          name: { value: 'Maison Lysa', absent: false },
          bio: { value: 'Pagnes tissés à Ouagadougou', absent: false },
          contactText: { value: '', absent: true },
        },
        flags: { ...base.profile.flags, photoPresent: 'yes' },
      },
    });
    const { data, sources } = toAuditData(d, ctx());
    const result = runCoreAudit(FRAMEWORK, data);
    const payload = toSavePayload({ auditId: 'a1', workspaceId: 'w1', draft: d, sources, result, framework: FRAMEWORK, capturedAtIso: '2026-12-02T10:00:00Z' });
    const evidenceIds = new Set((payload.evidence as { id: string }[]).map((e) => e.id));
    const criteria = payload.criteria as {
      criterion_id: string;
      status: string;
      score: number | null;
      evidence_ids: string[];
      method: string;
      justification: string | null;
      missing: string[];
    }[];
    expect(criteria).toHaveLength(80);
    // Justification (ADR-0054) : ce qui a été observé ou ce qui manque, jamais la grille de notation ni un code interne.
    const notes = new Set(CORE_SCORING.specs.map((s) => s.note).filter(Boolean));
    for (const c of criteria) {
      if (c.status === 'not_applicable') continue;
      expect(c.justification).not.toBeNull();
      expect(notes.has(c.justification ?? '')).toBe(false);
      expect(c.justification).not.toMatch(/[A-Z]+_\d{3}/);
      if (c.status === 'unavailable' && c.missing.length > 0) expect(c.justification).toMatch(/^Données manquantes pour le noter : « /);
      if (c.status === 'evaluated') expect(c.missing).toEqual([]);
    }
    for (const c of criteria) {
      if (c.status === 'evaluated') {
        expect(c.score).not.toBeNull();
        expect(c.evidence_ids.length).toBeGreaterThan(0);
        expect(c.method).toBe('algorithmic');
      } else {
        expect(c.score).toBeNull();
      }
      for (const id of c.evidence_ids) expect(evidenceIds.has(id)).toBe(true);
    }
    expect(criteria.some((c) => c.status === 'evaluated')).toBe(true);
    expect(criteria.some((c) => c.status === 'unavailable')).toBe(true);
    for (const r of payload.recommendations as { evidence_ids: string[]; observation: string; action: string; basis: string }[]) {
      // Une recommandation fondée sur une donnée manquante n'a, par nature, aucune preuve.
      if (r.basis !== 'missing_data') expect(r.evidence_ids.length).toBeGreaterThan(0);
      for (const id of r.evidence_ids) expect(evidenceIds.has(id)).toBe(true);
      expect(r.observation.length).toBeGreaterThan(0);
      expect(r.action.length).toBeLessThanOrEqual(500);
    }
    expect(payload).toMatchObject({ id: 'a1', workspace_id: 'w1', type: 'full', platform: 'Instagram', final_status: result.finalStatus });
    expect((payload.sources as { consent: boolean }[])[0]?.consent).toBe(true);
    expect((payload.score as { engine_version: string }).engine_version).toMatch(/^strateo-core-/);
  });

  it('justifications lisibles, N/D affiché comme tel', () => {
    expect(describeReason({ kind: 'fact', subject: 'x', label: 'Part des légendes avec appel à l’action', op: 'lt', threshold: 30, actual: 12.5, unit: 'percent' })).toBe(
      'Part des légendes avec appel à l’action : 12,5 % (inférieur à 30 %)',
    );
    expect(describeReason({ kind: 'fact', subject: 'x', label: 'Bio', op: 'absent', threshold: null, actual: null, unit: '' })).toBe('Bio : non relevé');
    expect(describeReason({ kind: 'fact', subject: 'x', label: 'Taux', op: 'gte', threshold: 2, actual: null, unit: 'percent' })).toBe(
      'Taux : N/D (au moins 2 %)',
    );
    const base = { status: 'unavailable', origin: 'none', reasons: [], note: 'Grille : 0 / 50 / 100.' } as const;
    expect(justificationOf({ ...base, missing: ['profile.bio_present'] }, 'algorithmic')).toBe('Données manquantes pour le noter : « Biographie présente ».');
    expect(justificationOf({ ...base, missing: [] }, 'manual')).toMatch(/^Évaluation humaine nécessaire/);
    expect(justificationOf({ ...base, missing: [] }, 'algorithmic')).toBe('Les données fournies ne suffisent pas à noter ce critère.');
    expect(justificationOf({ ...base, status: 'not_applicable', missing: [] }, 'algorithmic')).toBeNull();
    expect(justificationOf({ ...base, status: 'evaluated', origin: 'assessment', note: 'Ton cohérent.', missing: [] }, 'manual')).toBe('Ton cohérent.');
  });
});
