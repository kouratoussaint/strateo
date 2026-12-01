import {
  analyzeAccount,
  analyzePosts,
  INTERACTION_COMPONENTS,
  interactionsGrowth,
  localDay,
  metricOf,
  resolvePeriod,
  type Metric,
  type MetricKey,
} from '@strateo/analytics-engine';
import { analyzeText, analyzeTexts, foldText, normalizeSpaces, type TextAnalysis } from '@strateo/editorial-engine';
import { FACT_CATALOG, type FactValue } from '@strateo/recommendation-engine';
import { AuditInputError, type AuditData, type SourceRef } from './types.ts';

/** Seuil conventionnel : image « écrêtée » si plus de 20 % de ses pixels sont noirs ou blancs purs (ADR-0012). */
export const CLIPPING_THRESHOLD = 20;
/** Légende « en capitales » si plus de 50 % de ses lettres sont des majuscules. */
export const UPPERCASE_HEAVY_THRESHOLD = 50;
/** Contraste minimal du texte (WCAG 2.x, texte normal). */
export const WCAG_TEXT_CONTRAST = 4.5;

export interface DerivedFacts {
  readonly facts: Readonly<Record<string, FactValue>>;
  readonly sources: ReadonlyMap<string, SourceRef>;
}

const blank = (s: string): boolean => normalizeSpaces(s).length === 0;
const pct = (n: number, d: number): number | null => (d === 0 ? null : (n / d) * 100);

/**
 * Faits mesurés (catalogue frameworks/fact-catalog.json) à partir des données d'un audit, avec leurs preuves.
 * Un fait non mesurable est absent (N/D), jamais remplacé par 0.
 */
export function deriveFacts(data: AuditData): DerivedFacts {
  const facts: Record<string, FactValue> = {};
  const sources = new Map<string, SourceRef>();
  const register = (s: SourceRef | undefined): string[] => {
    if (s === undefined) return [];
    if (typeof s.id !== 'string' || s.id.length === 0) throw new AuditInputError('preuve sans identifiant');
    const known = sources.get(s.id);
    if (known !== undefined && known.source !== s.source) throw new AuditInputError(`preuve ${s.id} déclarée avec deux sources`);
    sources.set(s.id, s);
    return [s.id];
  };
  const set = (key: string, value: number | boolean | null | undefined, evidence: readonly string[]): void => {
    if (value === null || value === undefined) return;
    if (!FACT_CATALOG.has(key)) throw new AuditInputError(`fait inconnu : ${key}`);
    facts[key] = { value, evidenceIds: [...new Set(evidence)] };
  };
  const keywords = data.keywords ?? [];
  const offset = data.utcOffsetMinutes ?? 0;

  // --- Profil ---
  const p = data.profile;
  const pEv = register(p);
  let bio: TextAnalysis | null = null;
  if (p !== undefined) {
    if (p.name !== undefined) set('profile.name_present', p.name !== null && !blank(p.name), pEv);
    const brandName = data.brand?.name;
    if (p.name != null && !blank(p.name) && brandName != null && !blank(brandName)) {
      const same = normalizeSpaces(foldText(p.name)) === normalizeSpaces(foldText(brandName));
      set('profile.name_matches_brand', same, [...pEv, ...register(data.brand)]);
    }
    set('profile.photo_present', p.photoPresent, pEv);
    set('profile.cover_present', p.coverPresent, pEv);
    set('profile.services_described', p.servicesDescribed, pEv);
    set('commerce.catalog_present', p.catalogPresent, pEv);
    set('service.reviews_present', p.reviewsPresent, pEv);
    set('service.faq_present', p.faqPresent, pEv);
    set('commerce.conversion_path_present', p.conversionPathPresent, pEv);
    if (p.category !== undefined) set('profile.category_present', p.category !== null && !blank(p.category), pEv);
    if (p.bio !== undefined) {
      const present = p.bio !== null && !blank(p.bio);
      set('profile.bio_present', present, pEv);
      if (present) {
        bio = analyzeText(p.bio!, { keywords });
        set('profile.bio_words', bio.words, pEv);
        set('profile.bio_has_cta', bio.ctaCategories.length > 0, pEv);
        set('profile.bio_keyword_coverage', bio.keywordCoverage, pEv);
      }
    }
    if (p.contactText !== undefined) {
      const text = [p.bio ?? '', p.contactText ?? ''].join('\n');
      const a = analyzeText(text);
      const whatsapp = a.urls.some((u) => foldText(u).includes('wa.me')) || a.callsToAction.some((c) => c.phrase === 'whatsapp');
      const channels = (a.phones.length > 0 ? 1 : 0) + (a.emails.length > 0 ? 1 : 0) + (whatsapp ? 1 : 0);
      set('profile.contact_channels', channels, pEv);
      set('profile.phone_present', a.phones.length > 0, pEv);
    }
    if (p.location !== undefined) {
      set('profile.location_present', (p.location !== null && !blank(p.location)) || (bio?.location.length ?? 0) > 0, pEv);
    }
    if (p.hours !== undefined) {
      const inBio = bio !== null && (bio.hours.length > 0 || bio.openingHours.length > 0);
      set('profile.hours_present', (p.hours !== null && !blank(p.hours)) || inBio, pEv);
    }
    if (p.links !== undefined) {
      set('profile.link_present', (p.links?.length ?? 0) > 0 || (bio?.urls.length ?? 0) > 0, pEv);
    }
  }

  // --- Publications ---
  const posts = data.posts;
  const postEv = register(posts);
  let postsTotal: number | null = null;
  const captionAnalyses: TextAnalysis[] = [];
  if (posts !== undefined) {
    const components = posts.interactionComponents ?? INTERACTION_COMPONENTS;
    const analysis = analyzePosts(posts.items, {
      period: data.period,
      utcOffsetMinutes: offset,
      postsComplete: posts.complete,
      interactionComponents: components,
    });
    const value = (key: MetricKey): number | null => metricOf(analysis.metrics, key)?.value ?? null;
    const n = analysis.postCount;
    set('content.posts_analyzed', n, postEv);
    if (n > 0) set('content.dominant_format_share', (Math.max(...Object.values(analysis.formatCounts)) / n) * 100, postEv);
    set('regularity.posting_frequency', value('posting_frequency'), postEv);
    set('regularity.active_weeks_ratio', value('active_weeks_ratio'), postEv);
    set('regularity.longest_gap_days', value('longest_gap_days'), postEv);
    set('regularity.days_since_last_post', value('days_since_last_post'), postEv);
    if (posts.complete && n > 0) set('regularity.weekday_concentration', (Math.max(...analysis.weekdayCounts) / n) * 100, postEv);
    postsTotal = value('interactions_total');
    const frequency = value('posting_frequency');
    const target = data.objectives?.postsPerWeek;
    if (frequency !== null && target != null && target > 0) {
      set('regularity.frequency_vs_objective', (frequency / target) * 100, [...postEv, ...register(data.objectives)]);
    }

    // Publications de la période (mêmes bornes que l'analyse statistique).
    const { startDay, endDay } = resolvePeriod(data.period);
    const inPeriod = posts.items.filter((x) => {
      if (x.publishedAtMs === null) return false;
      const day = localDay(x.publishedAtMs, offset);
      return day >= startDay && day <= endDay;
    });

    // Interactions par publication : meilleur format et variation.
    const overall = value('mean_interactions_per_post');
    const formatMeans = Object.values(analysis.interactionsByFormat)
      .map((m: Metric | undefined) => m?.value ?? null)
      .filter((v): v is number => v !== null);
    if (overall !== null && overall > 0 && Object.keys(analysis.interactionsByFormat).length >= 2 &&
        formatMeans.length === Object.keys(analysis.interactionsByFormat).length) {
      set('engagement.best_format_ratio', Math.max(...formatMeans) / overall, postEv);
    }
    const perPost: number[] = [];
    let complete = true;
    for (const x of inPeriod) {
      let total = 0;
      for (const c of components) {
        const v = x.metrics?.[c];
        if (v === null || v === undefined) complete = false;
        else total += v;
      }
      perPost.push(total);
    }
    if (complete && perPost.length >= 3) {
      let sum = 0;
      for (const v of perPost) sum += v;
      const mean = sum / perPost.length;
      if (mean > 0) {
        let sq = 0;
        for (const v of perPost) sq += (v - mean) * (v - mean);
        set('engagement.interactions_variation', (Math.sqrt(sq / perPost.length) / mean) * 100, postEv);
      }
    }

    // Légendes.
    const captions = inPeriod.map((x) => x.caption).filter((c): c is string => c !== null && c !== undefined);
    if (captions.length > 0) {
      const texts = analyzeTexts(captions, { keywords });
      const items = texts.items.filter((_, i) => !blank(captions[i]!));
      captionAnalyses.push(...items);
      const m = items.length;
      const share = (pred: (a: TextAnalysis) => boolean): number | null => pct(items.filter(pred).length, m);
      set('content.duplicate_share', texts.duplicateShare, postEv);
      set('content.uppercase_heavy_share', share((a) => a.uppercaseRatio !== null && a.uppercaseRatio > UPPERCASE_HEAVY_THRESHOLD), postEv);
      set('content.long_sentence_share', share((a) => a.longSentences > 0), postEv);
      set('content.question_share', texts.shareWithQuestion, postEv);
      set('commerce.cta_share', texts.shareWithCta, postEv);
      set('commerce.price_share', share((a) => a.prices.length > 0), postEv);
      set('commerce.promotion_share', share((a) => a.promotions.length > 0 || a.discounts.length > 0), postEv);
      set('commerce.trust_signal_share', share((a) => a.trust.length > 0), postEv);
      set(
        'commerce.contact_in_posts_share',
        share((a) => a.phones.length > 0 || a.emails.length > 0 || a.ctaCategories.includes('contact')),
        postEv,
      );
      set('seo.hashtag_share', texts.shareWithHashtags, postEv);
      set('seo.mean_hashtags', texts.meanHashtags, postEv);
      set('seo.location_mention_share', share((a) => a.location.length > 0), postEv);
      set('seo.post_keyword_coverage', texts.keywordCoverage, postEv);
    }
    const visuals = inPeriod.filter((x) => (x.format === 'image' || x.format === 'carousel') && x.altText !== undefined);
    if (visuals.length > 0) {
      set('visual.alt_text_share', pct(visuals.filter((x) => x.altText != null && !blank(x.altText)).length, visuals.length), postEv);
    }
  }
  // Moyens de paiement : biographie et légendes analysées.
  if (bio !== null || captionAnalyses.length > 0) {
    const found = [bio, ...captionAnalyses].some((a) => a !== null && a.paymentDelivery.length > 0);
    set('commerce.payment_info_present', found, [...(bio !== null ? pEv : []), ...(captionAnalyses.length > 0 ? postEv : [])]);
  }

  // --- Compte et période précédente ---
  const acc = data.account;
  const accEv = register(acc);
  let accountInteractions: number | null = null;
  if (acc !== undefined) {
    const a = analyzeAccount({
      period: data.period,
      followersStart: acc.followersStart ?? null,
      followersEnd: acc.followersEnd ?? null,
      reach: acc.reach ?? null,
      interactions: acc.interactions ?? null,
    });
    const rateReach = metricOf(a.metrics, 'engagement_rate_reach')!.value;
    const rateFollowers = metricOf(a.metrics, 'engagement_rate_followers')!.value;
    set('engagement.rate_reach', rateReach, accEv);
    set('engagement.rate_followers', rateFollowers, accEv);
    set('engagement.audience_growth', metricOf(a.metrics, 'audience_growth')!.value, accEv);
    const o = data.objectives;
    if (o !== undefined) {
      if (rateReach !== null && o.engagementRateReach != null && o.engagementRateReach > 0) {
        set('engagement.rate_vs_objective', (rateReach / o.engagementRateReach) * 100, [...accEv, ...register(o)]);
      } else if (rateFollowers !== null && o.engagementRateFollowers != null && o.engagementRateFollowers > 0) {
        set('engagement.rate_vs_objective', (rateFollowers / o.engagementRateFollowers) * 100, [...accEv, ...register(o)]);
      }
    }
    accountInteractions = acc.interactions ?? null;
  }
  const prev = data.previous;
  if (prev !== undefined) {
    const prevEv = register(prev);
    const current = accountInteractions ?? postsTotal;
    if (current !== null) {
      const g = interactionsGrowth({ period: data.period, value: current }, { period: prev.period, value: prev.interactions });
      set('engagement.interactions_growth', g.value, [...(accountInteractions !== null ? accEv : postEv), ...prevEv]);
    }
  }

  // --- Visuels ---
  const images = data.images ?? [];
  if (images.length > 0) {
    const ev = images.flatMap((i) => register(i));
    const withBrand = images.filter((i) => i.brandCoverage !== null);
    if (withBrand.length > 0) {
      let s = 0;
      for (const i of withBrand) s += i.brandCoverage!;
      set('visual.brand_coverage', s / withBrand.length, withBrand.map((i) => i.id));
    }
    set('visual.clipped_share', pct(images.filter((i) => i.darkClipping + i.lightClipping > CLIPPING_THRESHOLD).length, images.length), ev);
    const forPlatform = (i: (typeof images)[number]) => i.formats.filter((f) => data.platform === null || f.platform === data.platform);
    const matched = images.filter((i) => forPlatform(i).length > 0);
    set('visual.format_match_share', pct(matched.length, images.length), ev);
    if (matched.length > 0) {
      set(
        'visual.below_size_share',
        pct(matched.filter((i) => !forPlatform(i).some((f) => f.meetsRecommendedSize)).length, matched.length),
        matched.map((i) => i.id),
      );
    }
  }
  const regions = (data.textRegions ?? []).filter((r) => r.separable);
  if (regions.length > 0) {
    set(
      'visual.low_text_contrast_share',
      pct(regions.filter((r) => r.ratio < WCAG_TEXT_CONTRAST).length, regions.length),
      regions.flatMap((r) => register(r)),
    );
  }

  // --- Contexte : kit de marque et objectifs ---
  if (data.brand !== undefined) {
    const bEv = register(data.brand);
    if (data.brand.colors !== undefined) set('visual.palette_defined', data.brand.colors.length > 0, bEv);
    if (data.brand.fonts !== undefined) set('visual.fonts_defined', data.brand.fonts.length > 0, bEv);
  }
  if (data.objectives !== undefined) {
    const o = data.objectives;
    const defined = [o.postsPerWeek, o.engagementRateReach, o.engagementRateFollowers].some((v) => v != null);
    set('regularity.objectives_defined', defined, register(o));
  }

  // --- Faits saisis ou vérifiés par l'utilisateur (prioritaires) ---
  for (const m of data.manualFacts ?? []) {
    const def = FACT_CATALOG.get(m.key);
    if (def === undefined) throw new AuditInputError(`fait inconnu : ${m.key}`);
    const ok = def.type === 'boolean' ? typeof m.value === 'boolean' : typeof m.value === 'number' && Number.isFinite(m.value);
    if (!ok) throw new AuditInputError(`${m.key} : valeur de type ${def.type} attendue`);
    set(m.key, m.value, register(m));
  }
  return { facts, sources };
}
