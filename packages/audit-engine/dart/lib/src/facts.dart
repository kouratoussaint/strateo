import 'dart:math' as math;

import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_editorial_engine/strateo_editorial_engine.dart' as ed;
import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;

import 'types.dart';

const double clippingThreshold = 20;
const double uppercaseHeavyThreshold = 50;
const double wcagTextContrast = 4.5;

class DerivedFacts {
  const DerivedFacts(this.facts, this.sources);
  final Map<String, rec.FactValue> facts;
  final Map<String, SourceRef> sources;
}

bool _blank(String s) => ed.normalizeSpaces(s).isEmpty;
double? _pct(int n, int d) => d == 0 ? null : (n / d) * 100;

/// Faits mesurés à partir des données d'un audit (miroir de deriveFacts en TypeScript).
DerivedFacts deriveFacts(AuditData data) {
  final facts = <String, rec.FactValue>{};
  final sources = <String, SourceRef>{};
  List<String> register(SourceRef? s) {
    if (s == null) return const [];
    if (s.id.isEmpty) throw AuditInputError('preuve sans identifiant');
    final known = sources[s.id];
    if (known != null && known.source != s.source) throw AuditInputError('preuve ${s.id} déclarée avec deux sources');
    sources[s.id] = s;
    return [s.id];
  }

  void set(String key, Object? value, List<String> evidence) {
    if (value == null) return;
    if (!rec.factCatalog.containsKey(key)) throw AuditInputError('fait inconnu : $key');
    facts[key] = rec.FactValue(value, evidenceIds: <String>{...evidence}.toList());
  }

  final keywords = data.keywords;
  final offset = data.utcOffsetMinutes;

  // --- Profil ---
  final p = data.profile;
  final pEv = register(p?.ref);
  ed.TextAnalysis? bio;
  if (p != null) {
    final name = p.name.value;
    if (p.name.present) set('profile.name_present', name != null && !_blank(name), pEv);
    final brandName = data.brand?.name;
    if (name != null && !_blank(name) && brandName != null && !_blank(brandName)) {
      final same = ed.normalizeSpaces(ed.foldText(name)) == ed.normalizeSpaces(ed.foldText(brandName));
      set('profile.name_matches_brand', same, [...pEv, ...register(data.brand?.ref)]);
    }
    set('profile.photo_present', p.photoPresent, pEv);
    set('profile.cover_present', p.coverPresent, pEv);
    set('profile.services_described', p.servicesDescribed, pEv);
    set('commerce.catalog_present', p.catalogPresent, pEv);
    set('service.reviews_present', p.reviewsPresent, pEv);
    set('service.faq_present', p.faqPresent, pEv);
    set('commerce.conversion_path_present', p.conversionPathPresent, pEv);
    if (p.category.present) {
      set('profile.category_present', p.category.value != null && !_blank(p.category.value!), pEv);
    }
    if (p.bio.present) {
      final text = p.bio.value;
      final present = text != null && !_blank(text);
      set('profile.bio_present', present, pEv);
      if (present) {
        bio = ed.analyzeText(text, keywords: keywords);
        set('profile.bio_words', bio.words.toDouble(), pEv);
        set('profile.bio_has_cta', bio.ctaCategories.isNotEmpty, pEv);
        set('profile.bio_keyword_coverage', bio.keywordCoverage, pEv);
      }
    }
    if (p.contactText.present) {
      final a = ed.analyzeText([p.bio.value ?? '', p.contactText.value ?? ''].join('\n'));
      final whatsapp =
          a.urls.any((u) => ed.foldText(u).contains('wa.me')) || a.callsToAction.any((c) => c.phrase == 'whatsapp');
      final channels = (a.phones.isNotEmpty ? 1 : 0) + (a.emails.isNotEmpty ? 1 : 0) + (whatsapp ? 1 : 0);
      set('profile.contact_channels', channels.toDouble(), pEv);
      set('profile.phone_present', a.phones.isNotEmpty, pEv);
    }
    if (p.location.present) {
      final l = p.location.value;
      set('profile.location_present', (l != null && !_blank(l)) || (bio?.location.length ?? 0) > 0, pEv);
    }
    if (p.hours.present) {
      final h = p.hours.value;
      final inBio = bio != null && (bio.hours.isNotEmpty || bio.openingHours.isNotEmpty);
      set('profile.hours_present', (h != null && !_blank(h)) || inBio, pEv);
    }
    if (p.links.present) {
      set('profile.link_present', (p.links.value?.length ?? 0) > 0 || (bio?.urls.length ?? 0) > 0, pEv);
    }
  }

  // --- Publications ---
  final posts = data.posts;
  final postEv = register(posts?.ref);
  double? postsTotal;
  final captionAnalyses = <ed.TextAnalysis>[];
  if (posts != null) {
    final components = posts.interactionComponents ?? an.InteractionComponent.values;
    final analysis = an.analyzePosts(
      [for (final x in posts.items) x.post],
      an.PostAnalysisOptions(
        period: data.period,
        utcOffsetMinutes: offset,
        postsComplete: posts.complete,
        interactionComponents: components,
      ),
    );
    double? value(an.MetricKey key) => an.metricOf(analysis.metrics, key)?.value;
    final n = analysis.postCount;
    set('content.posts_analyzed', n.toDouble(), postEv);
    if (n > 0) set('content.dominant_format_share', (analysis.formatCounts.values.reduce(math.max) / n) * 100, postEv);
    set('regularity.posting_frequency', value(an.MetricKey.postingFrequency), postEv);
    set('regularity.active_weeks_ratio', value(an.MetricKey.activeWeeksRatio), postEv);
    set('regularity.longest_gap_days', value(an.MetricKey.longestGapDays), postEv);
    set('regularity.days_since_last_post', value(an.MetricKey.daysSinceLastPost), postEv);
    if (posts.complete && n > 0) {
      set('regularity.weekday_concentration', (analysis.weekdayCounts.reduce(math.max) / n) * 100, postEv);
    }
    postsTotal = value(an.MetricKey.interactionsTotal);
    final frequency = value(an.MetricKey.postingFrequency);
    final target = data.objectives?.postsPerWeek;
    if (frequency != null && target != null && target > 0) {
      set('regularity.frequency_vs_objective', (frequency / target) * 100, [
        ...postEv,
        ...register(data.objectives?.ref),
      ]);
    }

    final period = an.resolvePeriod(data.period);
    final inPeriod = posts.items.where((x) {
      final ms = x.post.publishedAtMs;
      if (ms == null) return false;
      final day = an.localDay(ms, offset);
      return day >= period.startDay && day <= period.endDay;
    }).toList();

    final overall = value(an.MetricKey.meanInteractionsPerPost);
    final byFormat = analysis.interactionsByFormat.values.toList();
    final formatMeans = [for (final m in byFormat) ?m.value];
    if (overall != null && overall > 0 && byFormat.length >= 2 && formatMeans.length == byFormat.length) {
      set('engagement.best_format_ratio', formatMeans.reduce(math.max) / overall, postEv);
    }
    final perPost = <double>[];
    var complete = true;
    for (final x in inPeriod) {
      var total = 0.0;
      for (final c in components) {
        final v = x.post.metrics.component(c);
        if (v == null) {
          complete = false;
        } else {
          total += v;
        }
      }
      perPost.add(total);
    }
    if (complete && perPost.length >= 3) {
      var sum = 0.0;
      for (final v in perPost) {
        sum += v;
      }
      final mean = sum / perPost.length;
      if (mean > 0) {
        var sq = 0.0;
        for (final v in perPost) {
          sq += (v - mean) * (v - mean);
        }
        set('engagement.interactions_variation', (math.sqrt(sq / perPost.length) / mean) * 100, postEv);
      }
    }

    final captions = [for (final x in inPeriod) ?x.caption];
    if (captions.isNotEmpty) {
      final texts = ed.analyzeTexts(captions, keywords: keywords);
      final items = [
        for (var i = 0; i < captions.length; i++)
          if (!_blank(captions[i])) texts.items[i],
      ];
      captionAnalyses.addAll(items);
      final m = items.length;
      double? share(bool Function(ed.TextAnalysis) pred) => _pct(items.where(pred).length, m);
      set('content.duplicate_share', texts.duplicateShare, postEv);
      set(
        'content.uppercase_heavy_share',
        share((a) => a.uppercaseRatio != null && a.uppercaseRatio! > uppercaseHeavyThreshold),
        postEv,
      );
      set('content.long_sentence_share', share((a) => a.longSentences > 0), postEv);
      set('content.question_share', texts.shareWithQuestion, postEv);
      set('commerce.cta_share', texts.shareWithCta, postEv);
      set('commerce.price_share', share((a) => a.prices.isNotEmpty), postEv);
      set('commerce.promotion_share', share((a) => a.promotions.isNotEmpty || a.discounts.isNotEmpty), postEv);
      set('commerce.trust_signal_share', share((a) => a.trust.isNotEmpty), postEv);
      set(
        'commerce.contact_in_posts_share',
        share((a) => a.phones.isNotEmpty || a.emails.isNotEmpty || a.ctaCategories.contains(ed.CtaCategory.contact)),
        postEv,
      );
      set('seo.hashtag_share', texts.shareWithHashtags, postEv);
      set('seo.mean_hashtags', texts.meanHashtags, postEv);
      set('seo.location_mention_share', share((a) => a.location.isNotEmpty), postEv);
      set('seo.post_keyword_coverage', texts.keywordCoverage, postEv);
    }
    final visuals = inPeriod
        .where(
          (x) => (x.post.format == an.PostFormat.image || x.post.format == an.PostFormat.carousel) && x.altText.present,
        )
        .toList();
    if (visuals.isNotEmpty) {
      final described = visuals.where((x) => x.altText.value != null && !_blank(x.altText.value!)).length;
      set('visual.alt_text_share', _pct(described, visuals.length), postEv);
    }
  }
  if (bio != null || captionAnalyses.isNotEmpty) {
    final found = [?bio, ...captionAnalyses].any((a) => a.paymentDelivery.isNotEmpty);
    set('commerce.payment_info_present', found, [if (bio != null) ...pEv, if (captionAnalyses.isNotEmpty) ...postEv]);
  }

  // --- Compte et période précédente ---
  final acc = data.account;
  final accEv = register(acc?.ref);
  double? accountInteractions;
  if (acc != null) {
    final a = an.analyzeAccount(
      an.AccountInput(
        period: data.period,
        followersStart: acc.followersStart,
        followersEnd: acc.followersEnd,
        reach: acc.reach,
        interactions: acc.interactions,
      ),
    );
    final rateReach = an.metricOf(a.metrics, an.MetricKey.engagementRateReach)!.value;
    final rateFollowers = an.metricOf(a.metrics, an.MetricKey.engagementRateFollowers)!.value;
    set('engagement.rate_reach', rateReach, accEv);
    set('engagement.rate_followers', rateFollowers, accEv);
    set('engagement.audience_growth', an.metricOf(a.metrics, an.MetricKey.audienceGrowth)!.value, accEv);
    final o = data.objectives;
    if (o != null) {
      final targetReach = o.engagementRateReach;
      final targetFollowers = o.engagementRateFollowers;
      if (rateReach != null && targetReach != null && targetReach > 0) {
        set('engagement.rate_vs_objective', (rateReach / targetReach) * 100, [...accEv, ...register(o.ref)]);
      } else if (rateFollowers != null && targetFollowers != null && targetFollowers > 0) {
        set('engagement.rate_vs_objective', (rateFollowers / targetFollowers) * 100, [...accEv, ...register(o.ref)]);
      }
    }
    accountInteractions = acc.interactions;
  }
  final prev = data.previous;
  if (prev != null) {
    final prevEv = register(prev.ref);
    final current = accountInteractions ?? postsTotal;
    if (current != null) {
      final g = an.interactionsGrowth(
        an.PeriodTotal(period: data.period, value: current),
        an.PeriodTotal(period: prev.period, value: prev.interactions),
      );
      set('engagement.interactions_growth', g.value, [...(accountInteractions != null ? accEv : postEv), ...prevEv]);
    }
  }

  // --- Visuels ---
  final images = data.images;
  if (images.isNotEmpty) {
    final ev = [for (final i in images) ...register(i.ref)];
    final withBrand = images.where((i) => i.brandCoverage != null).toList();
    if (withBrand.isNotEmpty) {
      var s = 0.0;
      for (final i in withBrand) {
        s += i.brandCoverage!;
      }
      set('visual.brand_coverage', s / withBrand.length, [for (final i in withBrand) i.ref.id]);
    }
    set(
      'visual.clipped_share',
      _pct(images.where((i) => i.darkClipping + i.lightClipping > clippingThreshold).length, images.length),
      ev,
    );
    List<ImageFormat> forPlatform(ImageData i) =>
        i.formats.where((f) => data.platform == null || f.platform == data.platform).toList();
    final matched = images.where((i) => forPlatform(i).isNotEmpty).toList();
    set('visual.format_match_share', _pct(matched.length, images.length), ev);
    if (matched.isNotEmpty) {
      set(
        'visual.below_size_share',
        _pct(matched.where((i) => !forPlatform(i).any((f) => f.meetsRecommendedSize)).length, matched.length),
        [for (final i in matched) i.ref.id],
      );
    }
  }
  final regions = data.textRegions.where((r) => r.separable).toList();
  if (regions.isNotEmpty) {
    set(
      'visual.low_text_contrast_share',
      _pct(regions.where((r) => r.ratio < wcagTextContrast).length, regions.length),
      [for (final r in regions) ...register(r.ref)],
    );
  }

  // --- Contexte ---
  final brand = data.brand;
  if (brand != null) {
    final bEv = register(brand.ref);
    if (brand.colors != null) set('visual.palette_defined', brand.colors!.isNotEmpty, bEv);
    if (brand.fonts != null) set('visual.fonts_defined', brand.fonts!.isNotEmpty, bEv);
  }
  final o = data.objectives;
  if (o != null) {
    final defined = [o.postsPerWeek, o.engagementRateReach, o.engagementRateFollowers].any((v) => v != null);
    set('regularity.objectives_defined', defined, register(o.ref));
  }

  // --- Faits saisis ou vérifiés (prioritaires) ---
  for (final m in data.manualFacts) {
    final def = rec.factCatalog[m.key];
    if (def == null) throw AuditInputError('fait inconnu : ${m.key}');
    final v = m.value;
    final ok = def.type == 'boolean' ? v is bool : v is num && v.isFinite;
    if (!ok) throw AuditInputError('${m.key} : valeur de type ${def.type} attendue');
    set(m.key, v is num ? v.toDouble() : v, register(m.ref));
  }
  return DerivedFacts(facts, sources);
}
