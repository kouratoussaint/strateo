import { analyzeAccount, analyzePosts, type PostInput } from '@strateo/analytics-engine';
import { analyzeText, analyzeTexts } from '@strateo/editorial-engine';
import { FACT_CATALOG } from '@strateo/recommendation-engine';
import type { ImageAnalysis } from '@strateo/visual-engine';
import { describe, expect, it } from 'vitest';
import { applyDerived, buildFacts, factsFromBio, factsFromCaptions, factsFromImages, factsFromStats, type DerivedFact } from './facts';

const asMap = (facts: readonly DerivedFact[]) => Object.fromEntries(facts.map((f) => [f.key, f.value]));

const CAPTIONS = [
  'Poulet braisé à 2 500 FCFA ! Commandez maintenant sur WhatsApp au +226 70 00 00 00 #Ouaga #Food',
  'NOUVEAU MENU DISPONIBLE À OUAGA 2000 ?',
  'Poulet braisé à 2 500 FCFA ! Commandez maintenant sur WhatsApp au +226 70 00 00 00 #Ouaga #Food',
];

describe('faits issus des légendes', () => {
  // Valeurs établies à la main : 3 légendes, la 3e est un doublon de la 1re.
  const facts = asMap(factsFromCaptions(CAPTIONS, analyzeTexts(CAPTIONS, { keywords: ['poulet braisé', 'livraison'] })));

  it('reprend les parts calculées par le moteur éditorial', () => {
    expect(facts['commerce.cta_share']).toBeCloseTo(200 / 3, 12);
    expect(facts['content.question_share']).toBeCloseTo(100 / 3, 12);
    expect(facts['content.duplicate_share']).toBeCloseTo(100 / 3, 12);
    expect(facts['seo.hashtag_share']).toBeCloseTo(200 / 3, 12);
    expect(facts['seo.mean_hashtags']).toBeCloseTo(4 / 3, 12);
    expect(facts['seo.post_keyword_coverage']).toBe(50);
  });

  it('calcule les parts par légende selon la définition du catalogue', () => {
    expect(facts['content.uppercase_heavy_share']).toBeCloseTo(100 / 3, 12);
    expect(facts['content.long_sentence_share']).toBe(0);
    expect(facts['commerce.price_share']).toBeCloseTo(200 / 3, 12);
    expect(facts['commerce.trust_signal_share']).toBe(0);
    expect(facts['seo.location_mention_share']).toBe(100);
  });

  it('ne produit aucun fait sans légende non vide, ni couverture sans mot-clé', () => {
    expect(factsFromCaptions(['  '], analyzeTexts(['  ']))).toEqual([]);
    expect(asMap(factsFromCaptions(['Bonjour'], analyzeTexts(['Bonjour'])))).not.toHaveProperty('seo.post_keyword_coverage');
  });
});

describe('faits issus de la biographie', () => {
  it('mots (« Contactez-nous » compte pour un), appel à l’action et couverture des mots-clés', () => {
    const bio = analyzeText('Restaurant à Ouaga. Livraison rapide. Contactez-nous !', { keywords: ['livraison', 'grillades'] });
    expect(asMap(factsFromBio(bio))).toEqual({
      'profile.bio_words': 6,
      'profile.bio_has_cta': true,
      'profile.bio_keyword_coverage': 50,
    });
  });

  it('une biographie vide ne produit aucun fait', () => {
    expect(factsFromBio(analyzeText(''))).toEqual([]);
  });
});

const image = (darkClipping: number, lightClipping: number, brandCoverage: number | null): ImageAnalysis =>
  ({ darkClipping, lightClipping, brandCoverage }) as ImageAnalysis;

describe('faits issus des images', () => {
  it('part des images écrêtées à plus de 20 % (strictement) et couverture moyenne de marque', () => {
    const facts = asMap(factsFromImages([image(15, 6, 40), image(10, 10, null), image(0, 0, 80), image(30, 0, 0)]));
    expect(facts['visual.clipped_share']).toBe(50);
    expect(facts['visual.brand_coverage']).toBe(40);
  });

  it('sans couleur de marque, la couverture reste N/D', () => {
    expect(asMap(factsFromImages([image(0, 0, null)]))).toEqual({ 'visual.clipped_share': 0 });
    expect(factsFromImages([])).toEqual([]);
  });
});

describe('faits issus des statistiques', () => {
  const period = { start: '2026-11-01', end: '2026-11-14' };
  const posts: PostInput[] = [3, 5, 10].map((day) => ({
    id: `p${day}`,
    publishedAtMs: Date.UTC(2026, 10, day, 12),
    format: 'image',
  }));

  it('reprend les métriques disponibles et la croissance de l’audience', () => {
    const facts = asMap(
      factsFromStats(
        analyzePosts(posts, { period, postsComplete: true }),
        analyzeAccount({ period, followersStart: 200, followersEnd: 250 }),
      ),
    );
    // 3 publications en 14 jours ; silences : 2 (1–2), 1 (4), 4 (6–9), 4 (11–14) jours.
    expect(facts['regularity.posting_frequency']).toBe(1.5);
    expect(facts['regularity.active_weeks_ratio']).toBe(100);
    expect(facts['regularity.days_since_last_post']).toBe(4);
    expect(facts['regularity.longest_gap_days']).toBe(4);
    expect(facts['engagement.audience_growth']).toBe(25);
  });

  it('un échantillon laisse le rythme N/D : aucun fait n’est inventé', () => {
    const facts = factsFromStats(analyzePosts(posts, { period, postsComplete: false }), analyzeAccount({ period }));
    expect(facts).toEqual([]);
  });
});

describe('cohérence avec le catalogue des faits', () => {
  it('chaque fait produit existe et a le type du catalogue', () => {
    const all = [
      ...factsFromCaptions(CAPTIONS, analyzeTexts(CAPTIONS, { keywords: ['poulet'] })),
      ...factsFromBio(analyzeText('Contactez-nous', { keywords: ['poulet'] })),
      ...factsFromImages([image(0, 0, 10)]),
      ...factsFromStats(
        analyzePosts([], { period: { start: '2026-11-01', end: '2026-11-07' }, postsComplete: true }),
        analyzeAccount({ period: { start: '2026-11-01', end: '2026-11-07' }, followersStart: 1, followersEnd: 2 }),
      ),
    ];
    expect(all.length).toBeGreaterThan(15);
    for (const f of all) {
      const def = FACT_CATALOG.get(f.key);
      expect(def, f.key).toBeDefined();
      expect(typeof f.value).toBe(def?.type);
    }
  });
});

describe('saisie des faits', () => {
  it('reprend les faits calculés avec leur valeur exacte et un affichage arrondi', () => {
    const entries = applyDerived({}, [
      { key: 'commerce.cta_share', value: 200 / 3, origin: 'texte' },
      { key: 'profile.bio_has_cta', value: false, origin: 'texte' },
    ]);
    expect(entries['commerce.cta_share']).toEqual({ raw: '66,67', origin: 'texte', exact: 200 / 3 });
    expect(entries['profile.bio_has_cta']).toEqual({ raw: 'false', origin: 'texte', exact: false });
    const built = buildFacts(entries, FACT_CATALOG);
    expect(built.facts['commerce.cta_share']).toEqual({ value: 200 / 3, evidenceIds: ['labo:texte'] });
    expect(built.facts['profile.bio_has_cta']).toEqual({ value: false, evidenceIds: ['labo:texte'] });
  });

  it('lit les saisies, laisse vide = N/D et signale les nombres illisibles', () => {
    const built = buildFacts(
      {
        'profile.photo_present': { raw: 'true', origin: 'saisie' },
        'profile.cover_present': { raw: '', origin: 'saisie' },
        'seo.mean_hashtags': { raw: '2,5', origin: 'saisie' },
        'service.response_rate': { raw: '', origin: 'saisie' },
        'service.channels': { raw: 'trois', origin: 'saisie' },
        'fait.inconnu': { raw: '1', origin: 'saisie' },
      },
      FACT_CATALOG,
    );
    expect(built.facts).toEqual({
      'profile.photo_present': { value: true, evidenceIds: ['labo:saisie'] },
      'seo.mean_hashtags': { value: 2.5, evidenceIds: ['labo:saisie'] },
    });
    expect(Object.keys(built.errors)).toEqual(['service.channels']);
  });
});
