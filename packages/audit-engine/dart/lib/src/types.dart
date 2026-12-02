/// Types du moteur d'audit (mode Core). Miroir de packages/audit-engine/ts/src/types.ts.
library;

import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

class AuditInputError implements Exception {
  AuditInputError(this.message);
  final String message;
  @override
  String toString() => 'AuditInputError: $message';
}

const List<String> auditTypes = ['full', 'profile', 'visual', 'text', 'performance', 'creative_ad', 'prospect'];

/// Valeur d'un champ relevé : [Field.absent] = non relevé (N/D) ; [Field.of] null = relevé et vide.
class Field<T> {
  const Field.absent() : present = false, value = null;
  const Field.of(this.value) : present = true;
  final bool present;
  final T? value;

  static Field<T> read<T>(Map<String, Object?> json, String key) =>
      json.containsKey(key) ? Field<T>.of(json[key] as T?) : Field<T>.absent();
}

class SourceRef {
  const SourceRef(this.id, this.source, [this.confidence]);
  final String id;
  final sc.EvidenceSource source;
  final double? confidence;

  static SourceRef fromJson(Map<String, Object?> json) => SourceRef(
    json['id']! as String,
    sc.EvidenceSource.fromWire(json['source']! as String),
    (json['confidence'] as num?)?.toDouble(),
  );
}

List<String>? _strings(Object? o) => o == null ? null : [for (final s in o as List<Object?>) s! as String];

class ProfileData {
  const ProfileData(
    this.ref, {
    this.name = const Field.absent(),
    this.bio = const Field.absent(),
    this.category = const Field.absent(),
    this.contactText = const Field.absent(),
    this.location = const Field.absent(),
    this.hours = const Field.absent(),
    this.links = const Field.absent(),
    this.photoPresent,
    this.coverPresent,
    this.servicesDescribed,
    this.catalogPresent,
    this.reviewsPresent,
    this.faqPresent,
    this.conversionPathPresent,
  });

  factory ProfileData.fromJson(Map<String, Object?> json) => ProfileData(
    SourceRef.fromJson(json),
    name: Field.read<String>(json, 'name'),
    bio: Field.read<String>(json, 'bio'),
    category: Field.read<String>(json, 'category'),
    contactText: Field.read<String>(json, 'contactText'),
    location: Field.read<String>(json, 'location'),
    hours: Field.read<String>(json, 'hours'),
    links: json.containsKey('links') ? Field<List<String>>.of(_strings(json['links'])) : const Field.absent(),
    photoPresent: json['photoPresent'] as bool?,
    coverPresent: json['coverPresent'] as bool?,
    servicesDescribed: json['servicesDescribed'] as bool?,
    catalogPresent: json['catalogPresent'] as bool?,
    reviewsPresent: json['reviewsPresent'] as bool?,
    faqPresent: json['faqPresent'] as bool?,
    conversionPathPresent: json['conversionPathPresent'] as bool?,
  );

  final SourceRef ref;
  final Field<String> name;
  final Field<String> bio;
  final Field<String> category;
  final Field<String> contactText;
  final Field<String> location;
  final Field<String> hours;
  final Field<List<String>> links;
  final bool? photoPresent;
  final bool? coverPresent;
  final bool? servicesDescribed;
  final bool? catalogPresent;
  final bool? reviewsPresent;
  final bool? faqPresent;
  final bool? conversionPathPresent;
}

class PostRecord {
  const PostRecord(this.post, {this.caption, this.altText = const Field.absent()});

  factory PostRecord.fromJson(Map<String, Object?> json) => PostRecord(
    an.PostInput.fromJson(json),
    caption: json['caption'] as String?,
    altText: Field.read<String>(json, 'altText'),
  );

  final an.PostInput post;
  final String? caption;
  final Field<String> altText;
}

class PostsData {
  const PostsData(this.ref, {required this.items, required this.complete, this.interactionComponents});

  factory PostsData.fromJson(Map<String, Object?> json) => PostsData(
    SourceRef.fromJson(json),
    items: [for (final p in json['items']! as List<Object?>) PostRecord.fromJson(p! as Map<String, Object?>)],
    complete: json['complete']! as bool,
    interactionComponents: json['interactionComponents'] == null
        ? null
        : [
            for (final c in json['interactionComponents']! as List<Object?>)
              an.InteractionComponent.fromWire(c! as String),
          ],
  );

  final SourceRef ref;
  final List<PostRecord> items;
  final bool complete;
  final List<an.InteractionComponent>? interactionComponents;
}

class AccountData {
  const AccountData(this.ref, {this.followersStart, this.followersEnd, this.reach, this.interactions});

  factory AccountData.fromJson(Map<String, Object?> json) => AccountData(
    SourceRef.fromJson(json),
    followersStart: (json['followersStart'] as num?)?.toDouble(),
    followersEnd: (json['followersEnd'] as num?)?.toDouble(),
    reach: (json['reach'] as num?)?.toDouble(),
    interactions: (json['interactions'] as num?)?.toDouble(),
  );

  final SourceRef ref;
  final double? followersStart;
  final double? followersEnd;
  final double? reach;
  final double? interactions;
}

class PreviousPeriodData {
  const PreviousPeriodData(this.ref, {required this.period, required this.interactions});

  factory PreviousPeriodData.fromJson(Map<String, Object?> json) => PreviousPeriodData(
    SourceRef.fromJson(json),
    period: an.Period.fromJson(json['period']! as Map<String, Object?>),
    interactions: (json['interactions'] as num?)?.toDouble(),
  );

  final SourceRef ref;
  final an.Period period;
  final double? interactions;
}

class ImageFormat {
  const ImageFormat(this.platform, this.meetsRecommendedSize);
  final String platform;
  final bool meetsRecommendedSize;
}

class ImageData {
  const ImageData(
    this.ref, {
    required this.brandCoverage,
    required this.darkClipping,
    required this.lightClipping,
    required this.formats,
  });

  factory ImageData.fromJson(Map<String, Object?> json) => ImageData(
    SourceRef.fromJson(json),
    brandCoverage: (json['brandCoverage'] as num?)?.toDouble(),
    darkClipping: (json['darkClipping']! as num).toDouble(),
    lightClipping: (json['lightClipping']! as num).toDouble(),
    formats: [
      for (final raw in json['formats']! as List<Object?>)
        if (raw case final Map<String, Object?> f)
          ImageFormat(f['platform']! as String, f['meetsRecommendedSize']! as bool),
    ],
  );

  final SourceRef ref;
  final double? brandCoverage;
  final double darkClipping;
  final double lightClipping;
  final List<ImageFormat> formats;
}

class TextRegionData {
  const TextRegionData(this.ref, {required this.ratio, required this.separable});

  factory TextRegionData.fromJson(Map<String, Object?> json) => TextRegionData(
    SourceRef.fromJson(json),
    ratio: (json['ratio']! as num).toDouble(),
    separable: json['separable']! as bool,
  );

  final SourceRef ref;
  final double ratio;
  final bool separable;
}

class BrandData {
  const BrandData(this.ref, {this.name, this.colors, this.fonts});

  factory BrandData.fromJson(Map<String, Object?> json) => BrandData(
    SourceRef.fromJson(json),
    name: json['name'] as String?,
    colors: _strings(json['colors']),
    fonts: _strings(json['fonts']),
  );

  final SourceRef ref;
  final String? name;
  final List<String>? colors;
  final List<String>? fonts;
}

class ObjectivesData {
  const ObjectivesData(this.ref, {this.postsPerWeek, this.engagementRateReach, this.engagementRateFollowers});

  factory ObjectivesData.fromJson(Map<String, Object?> json) => ObjectivesData(
    SourceRef.fromJson(json),
    postsPerWeek: (json['postsPerWeek'] as num?)?.toDouble(),
    engagementRateReach: (json['engagementRateReach'] as num?)?.toDouble(),
    engagementRateFollowers: (json['engagementRateFollowers'] as num?)?.toDouble(),
  );

  final SourceRef ref;
  final double? postsPerWeek;
  final double? engagementRateReach;
  final double? engagementRateFollowers;
}

class ManualFact {
  /// [value] : bool ou nombre.
  const ManualFact(this.ref, this.key, this.value);

  factory ManualFact.fromJson(Map<String, Object?> json) =>
      ManualFact(SourceRef.fromJson(json), json['key']! as String, json['value']!);

  final SourceRef ref;
  final String key;
  final Object value;
}

class Assessment {
  const Assessment(this.ref, this.criterionId, this.score, [this.note]);

  factory Assessment.fromJson(Map<String, Object?> json) => Assessment(
    SourceRef.fromJson(json),
    json['criterionId']! as String,
    (json['score']! as num).toDouble(),
    json['note'] as String?,
  );

  final SourceRef ref;
  final String criterionId;
  final double score;
  final String? note;
}

class AuditData {
  const AuditData({
    required this.type,
    required this.platform,
    required this.sector,
    required this.period,
    this.utcOffsetMinutes = 0,
    this.keywords = const [],
    this.brand,
    this.objectives,
    this.profile,
    this.posts,
    this.account,
    this.previous,
    this.images = const [],
    this.textRegions = const [],
    this.manualFacts = const [],
    this.assessments = const [],
  });

  factory AuditData.fromJson(Map<String, Object?> json) {
    T? opt<T>(String key, T Function(Map<String, Object?>) f) =>
        json[key] == null ? null : f(json[key]! as Map<String, Object?>);
    List<T> list<T>(String key, T Function(Map<String, Object?>) f) => [
      for (final x in (json[key] as List<Object?>? ?? const [])) f(x! as Map<String, Object?>),
    ];
    return AuditData(
      type: json['type']! as String,
      platform: json['platform'] as String?,
      sector: json['sector'] as String?,
      period: an.Period.fromJson(json['period']! as Map<String, Object?>),
      utcOffsetMinutes: json['utcOffsetMinutes'] as int? ?? 0,
      keywords: _strings(json['keywords']) ?? const [],
      brand: opt('brand', BrandData.fromJson),
      objectives: opt('objectives', ObjectivesData.fromJson),
      profile: opt('profile', ProfileData.fromJson),
      posts: opt('posts', PostsData.fromJson),
      account: opt('account', AccountData.fromJson),
      previous: opt('previous', PreviousPeriodData.fromJson),
      images: list('images', ImageData.fromJson),
      textRegions: list('textRegions', TextRegionData.fromJson),
      manualFacts: list('manualFacts', ManualFact.fromJson),
      assessments: list('assessments', Assessment.fromJson),
    );
  }

  final String type;
  final String? platform;
  final String? sector;
  final an.Period period;
  final int utcOffsetMinutes;
  final List<String> keywords;
  final BrandData? brand;
  final ObjectivesData? objectives;
  final ProfileData? profile;
  final PostsData? posts;
  final AccountData? account;
  final PreviousPeriodData? previous;
  final List<ImageData> images;
  final List<TextRegionData> textRegions;
  final List<ManualFact> manualFacts;
  final List<Assessment> assessments;
}

class CriterionEvaluation {
  const CriterionEvaluation({
    required this.criterionId,
    required this.dimensionId,
    required this.status,
    required this.score,
    required this.origin,
    required this.basis,
    required this.band,
    required this.evidenceIds,
    required this.reasons,
    required this.note,
    this.missing = const [],
  });

  final String criterionId;
  final String dimensionId;

  /// evaluated, unavailable ou not_applicable.
  final String status;
  final double? score;

  /// core, assessment ou none.
  final String origin;
  final String? basis;
  final int? band;
  final List<String> evidenceIds;
  final List<rec.Reason> reasons;
  final String? note;

  /// Critère non disponible : faits de la grille Core non fournis, dans l'ordre de la grille (ADR-0054) ; vide sinon.
  final List<String> missing;
}

class CoreAuditResult {
  const CoreAuditResult({
    required this.type,
    required this.scope,
    required this.facts,
    required this.criteria,
    required this.score,
    required this.recommendations,
    required this.finalStatus,
  });

  final String type;
  final List<String> scope;
  final Map<String, rec.FactValue> facts;
  final List<CriterionEvaluation> criteria;
  final sc.ScoreResult score;
  final rec.RecommendationResult recommendations;

  /// completed si le score est publié, sinon partial.
  final String finalStatus;
}
