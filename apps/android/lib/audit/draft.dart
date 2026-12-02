import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../data/social.dart';
import 'numbers.dart';
import 'text_regions.dart';
import 'time.dart';

/// Types d'audit proposés à la saisie (V1), parité avec apps/web/src/audit/draft.ts.
const draftAuditTypes = ['full', 'profile', 'visual', 'text', 'performance', 'prospect'];

/// Types dont le périmètre comprend la dimension visuelle (visuels publiés, kit de marque, ADR-0035).
const visualAuditTypes = {'full', 'visual', 'prospect'};

/// Types dont le périmètre comprend la régularité ou l'engagement : objectifs chiffrés proposés à la saisie.
const objectiveAuditTypes = {'full', 'performance', 'prospect'};

/// Objectifs chiffrés de la période : publications par semaine, taux d'engagement visés (%).
const objectiveFields = ['postsPerWeek', 'engagementRateReach', 'engagementRateFollowers'];

/// Types dont le périmètre comprend la bio ou les légendes : textes d'un PDF proposés à la saisie (ADR-0036).
const textAuditTypes = {'full', 'profile', 'text', 'prospect'};

/// Visuel publié analysé sur l'appareil (ADR-0035) : seules les mesures utiles à l'audit sont gardées.
class ImageDraft {
  const ImageDraft({
    required this.key,
    required this.name,
    required this.sha256,
    required this.width,
    required this.height,
    required this.brandCoverage,
    required this.darkClipping,
    required this.lightClipping,
    required this.formats,
    this.textRegions = const [],
  });

  final String key;
  final String name;
  final String sha256;
  final int width;
  final int height;

  /// Part de la palette proche des couleurs de marque (%), null sans couleurs de marque.
  final double? brandCoverage;
  final double darkClipping;
  final double lightClipping;
  final List<({String platform, bool meetsRecommendedSize})> formats;

  /// Zones de texte indiquées et mesurées sur l'appareil (ADR-0043).
  final List<TextRegionDraft> textRegions;

  ImageDraft withTextRegions(List<TextRegionDraft> regions) => ImageDraft(
    key: key,
    name: name,
    sha256: sha256,
    width: width,
    height: height,
    brandCoverage: brandCoverage,
    darkClipping: darkClipping,
    lightClipping: lightClipping,
    formats: formats,
    textRegions: List.unmodifiable(regions),
  );
}

/// Kit de marque de l'espace (ADR-0033) : seules les listes non vides sont transmises (vide = non renseigné, N/D).
/// Nom : celui saisi dans le kit (null sinon), jamais le nom de l'espace (ADR-0054).
class BrandContext {
  const BrandContext({required this.name, required this.colors, required this.fonts});
  final String? name;
  final List<String> colors;
  final List<String> fonts;
}

const auditTypeLabels = {
  'full': 'Audit complet',
  'profile': 'Profil',
  'visual': 'Visuel',
  'text': 'Textes et légendes',
  'performance': 'Performances',
  'creative_ad': 'Publicité créative',
  'prospect': 'Prospect (données publiques)',
};

/// Présence relevée : oui, non, ou non relevée (N/D).
enum TriState {
  unknown('Non relevé'),
  yes('Oui'),
  no('Non');

  const TriState(this.label);
  final String label;
}

/// Champ de texte du profil : valeur, ou absence constatée ; vide et non coché = non relevé.
class TextCapture {
  String value = '';
  bool absent = false;
}

const profileTextFields = ['name', 'bio', 'category', 'contactText', 'location', 'hours', 'links'];
const profileFlags = [
  'photoPresent',
  'coverPresent',
  'servicesDescribed',
  'catalogPresent',
  'reviewsPresent',
  'faqPresent',
  'conversionPathPresent',
];

class PostDraft {
  PostDraft(this.key);

  final String key;
  String date = '';
  String time = '';
  an.PostFormat format = an.PostFormat.image;
  String caption = '';
  String reactions = '';
  String comments = '';
  String shares = '';
  String saves = '';
  String reach = '';
}

/// Brouillon d'audit (formulaire) ; champ vide = non relevé (N/D), jamais 0 (ADR-0021).
class AuditDraft {
  AuditDraft({required this.type, required this.platform, required this.periodStart, required this.periodEnd});

  String type;
  Platform? platform;
  String? accountId;
  String periodStart;
  String periodEnd;
  String keywords = '';

  bool profileEnabled = true;
  sc.EvidenceSource profileSource = sc.EvidenceSource.manualEntry;
  final Map<String, TextCapture> profileText = {for (final f in profileTextFields) f: TextCapture()};
  final Map<String, TriState> profileFlagValues = {for (final f in profileFlags) f: TriState.unknown};

  /// Bio tirée d'un fichier (PDF textuel), reprise dans la provenance ; le fichier n'est pas conservé.
  String? profileImportLabel;

  /// Profil lu par l'API puis modifié à la main : la source devient la saisie, la trace de la lecture est gardée
  /// (ADR-0048, parité Web).
  void markProfileEdited() {
    if (profileSource != sc.EvidenceSource.api) return;
    profileSource = sc.EvidenceSource.manualEntry;
    if (profileImportLabel != null) profileImportLabel = '$profileImportLabel, puis modifié à la saisie';
  }

  bool accountEnabled = false;
  sc.EvidenceSource accountSource = sc.EvidenceSource.manualEntry;
  String followersStart = '';
  String followersEnd = '';
  String accountReach = '';
  String interactions = '';

  /// Export quotidien importé (nom et empreinte), repris dans la provenance ; le fichier n'est pas conservé.
  String? accountImportLabel;

  /// Statistiques importées puis modifiées à la main : la source devient la saisie et la provenance garde la trace du
  /// fichier (même règle que les publications, parité Web).
  void markAccountEdited() {
    if (accountSource == sc.EvidenceSource.manualEntry || accountImportLabel == null) return;
    accountSource = sc.EvidenceSource.manualEntry;
    accountImportLabel = '$accountImportLabel, puis modifié à la saisie';
  }

  bool postsEnabled = false;
  sc.EvidenceSource postsSource = sc.EvidenceSource.manualEntry;
  bool postsComplete = false;
  final List<PostDraft> posts = [];

  /// Fichier importé (nom et empreinte), repris dans la provenance ; le fichier lui-même n'est pas conservé.
  String? postsImportLabel;

  /// Publications importées puis modifiées à la main : la source devient la saisie (plus prudente),
  /// la provenance garde la trace du fichier (parité Web, ADR-0026).
  void markPostsEdited() {
    if (postsSource == sc.EvidenceSource.manualEntry) return;
    postsSource = sc.EvidenceSource.manualEntry;
    if (postsImportLabel != null) postsImportLabel = '$postsImportLabel, puis modifié à la saisie';
  }

  /// Visuels publiés analysés sur l'appareil (ADR-0035).
  final List<ImageDraft> images = [];

  /// Objectifs chiffrés déclarés (vide = non renseigné, N/D).
  final Map<String, String> objectives = {for (final f in objectiveFields) f: ''};

  /// Aucun objectif chiffré n'est défini (constat, noté par REGULARITY_010), à ne pas confondre avec une absence de saisie.
  bool objectivesNone = false;

  /// Visuels retenus : au moins un visuel et type d'audit comprenant la dimension visuelle.
  bool get imagesUsed => images.isNotEmpty && visualAuditTypes.contains(type);

  bool attested = false;
}

/// Valeurs d'un export quotidien versées dans la saisie (parité Web). Source « export » seulement si toutes les valeurs
/// renseignées en viennent ; une valeur gardée de la saisie (la portée, par exemple) rend l'ensemble « saisie ».
void applyAccountImport(
  AuditDraft d, {
  int? followersStart,
  int? followersEnd,
  int? interactions,
  required String label,
}) {
  final next = {
    'followersStart': followersStart?.toString() ?? d.followersStart,
    'followersEnd': followersEnd?.toString() ?? d.followersEnd,
    'interactions': interactions?.toString() ?? d.interactions,
  };
  final provided = {'followersStart': followersStart, 'followersEnd': followersEnd, 'interactions': interactions};
  final kept = next.entries.any((e) => provided[e.key] == null && e.value.trim().isNotEmpty);
  final mixed = kept || d.accountReach.trim().isNotEmpty;
  d
    ..followersStart = next['followersStart']!
    ..followersEnd = next['followersEnd']!
    ..interactions = next['interactions']!
    ..accountEnabled = true
    ..accountSource = mixed ? sc.EvidenceSource.manualEntry : sc.EvidenceSource.export
    ..accountImportLabel = mixed ? '$label, complété à la saisie' : label;
}

/// Publications saisies sans date : le moteur ne les analyse pas (elles ne peuvent être situées dans la période).
int undatedPosts(AuditDraft d) => d.postsEnabled ? d.posts.where((p) => p.date.trim().isEmpty).length : 0;

/// Textes retenus d'un PDF textuel, vérifiés par l'utilisateur (ADR-0036).
class PdfTextsChoice {
  const PdfTextsChoice({
    required this.bio,
    required this.captions,
    required this.fileName,
    required this.sha256,
    this.origin = 'pdf',
    this.confidence,
  });

  /// Paragraphe(s) retenu(s) comme bio du profil, null si aucun.
  final String? bio;

  /// Une publication par paragraphe retenu : légende et date (AAAA-MM-JJ, vide = inconnue).
  final List<({String text, String date})> captions;

  /// Fichier d'origine pour la provenance : nom et empreinte SHA-256.
  final String fileName;
  final String sha256;

  /// « pdf » (PDF textuel), « ocr » (capture lue par reconnaissance de texte, ADR-0044) ou « pdf_ocr » (PDF scanné
  /// lu de même, ADR-0047).
  final String origin;

  /// Confiance moyenne de la lecture OCR (0–100).
  final double? confidence;
}

/// Textes d'un PDF versés dans la saisie : bio du profil et légendes (format « Autre », mesures N/D ; date indiquée par
/// l'utilisateur, sans quoi la publication n'est pas analysée). Source « saisie » (texte corrigeable, publication non
/// garantie) ; provenance : nom et empreinte du fichier (parité avec applyPdfTexts en TypeScript).
void applyPdfTexts(AuditDraft d, PdfTextsChoice choice, String Function(int index) newKey) {
  final digest = 'empreinte SHA-256 ${choice.sha256.substring(0, 12)}';
  final ocr =
      'lu${choice.origin == 'ocr' ? 'e' : ''} sur l’appareil par reconnaissance de texte '
      '(OCR${choice.confidence == null ? '' : ', confiance moyenne ${choice.confidence!.round()} %'}), $digest';
  final file = switch (choice.origin) {
    'ocr' => 'de la capture « ${choice.fileName} » $ocr',
    'pdf_ocr' => 'du PDF scanné « ${choice.fileName} » $ocr',
    _ => 'du PDF « ${choice.fileName} », $digest',
  };
  final bio = choice.bio?.trim() ?? '';
  if (bio.isNotEmpty) {
    d
      ..profileEnabled = true
      ..profileSource = sc.EvidenceSource.manualEntry
      ..profileImportLabel = 'bio tirée $file';
    d.profileText['bio']!
      ..value = bio
      ..absent = false;
  }
  final captions = [
    for (final c in choice.captions)
      if (c.text.trim().isNotEmpty) (text: c.text.trim(), date: c.date.trim()),
  ];
  if (captions.isNotEmpty) {
    d.markPostsEdited();
    final label = 'légendes tirées $file';
    d
      ..postsEnabled = true
      ..postsSource = sc.EvidenceSource.manualEntry
      ..postsImportLabel = d.postsImportLabel == null ? label : '${d.postsImportLabel} ; $label';
    for (var i = 0; i < captions.length; i++) {
      d.posts.add(
        PostDraft(newKey(i))
          ..format = an.PostFormat.other
          ..caption = captions[i].text
          ..date = captions[i].date,
      );
    }
  }
}

class DraftIssue {
  const DraftIssue(this.field, this.message);

  final String field;
  final String message;
}

final _isoDate = RegExp(r'^\d{4}-\d{2}-\d{2}$');

/// Contrôles avant analyse : période, nombres, dates des publications, données minimales, attestation.
List<DraftIssue> validateDraft(AuditDraft d) {
  final issues = <DraftIssue>[];
  if (!_isoDate.hasMatch(d.periodStart) || !_isoDate.hasMatch(d.periodEnd)) {
    issues.add(const DraftIssue('period', 'Indiquez le début et la fin de la période analysée.'));
  } else if (d.periodEnd.compareTo(d.periodStart) < 0) {
    issues.add(const DraftIssue('period', 'La fin de la période doit suivre son début.'));
  }
  if (d.accountEnabled) {
    for (final (f, v) in [
      ('followersStart', d.followersStart),
      ('followersEnd', d.followersEnd),
      ('reach', d.accountReach),
      ('interactions', d.interactions),
    ]) {
      if (isInvalidNumber(v)) issues.add(DraftIssue('account.$f', 'Nombre entier ou décimal positif attendu.'));
    }
  }
  if (d.postsEnabled) {
    for (var i = 0; i < d.posts.length; i++) {
      final p = d.posts[i];
      if (p.date.isNotEmpty && (p.date.compareTo(d.periodStart) < 0 || p.date.compareTo(d.periodEnd) > 0)) {
        issues.add(DraftIssue('posts.$i.date', 'Publication ${i + 1} : la date est hors de la période.'));
      }
      for (final (f, v) in [
        ('reactions', p.reactions),
        ('comments', p.comments),
        ('shares', p.shares),
        ('saves', p.saves),
        ('reach', p.reach),
      ]) {
        if (isInvalidNumber(v)) issues.add(DraftIssue('posts.$i.$f', 'Publication ${i + 1} : nombre attendu.'));
      }
    }
  }
  final anyData = d.profileEnabled || d.accountEnabled || (d.postsEnabled && d.posts.isNotEmpty) || d.imagesUsed;
  if (!anyData) {
    issues.add(const DraftIssue('data', 'Renseignez au moins le profil, le compte, une publication ou un visuel.'));
  }
  if (objectiveAuditTypes.contains(d.type) && !d.objectivesNone) {
    for (final f in objectiveFields) {
      final raw = d.objectives[f]!;
      if (raw.trim().isEmpty) continue;
      final v = parseFrenchNumber(raw);
      if (v == null || v.isNaN || v <= 0) {
        issues.add(DraftIssue('objectives.$f', 'Objectif supérieur à 0 attendu.'));
      } else if (f == 'postsPerWeek' && v > 100) {
        issues.add(DraftIssue('objectives.$f', '100 publications par semaine au plus.'));
      }
    }
  }
  if (!d.attested) {
    issues.add(const DraftIssue('attested', 'Confirmez que les données proviennent de sources autorisées.'));
  }
  return issues;
}

/// Une source de l'audit : identifiant de preuve (UUID) partagé par le moteur et la base.
class DraftSource {
  const DraftSource({
    required this.evidenceId,
    required this.sourceId,
    required this.kind,
    required this.evidenceSource,
    required this.provenance,
    this.excerpt,
  });

  final String evidenceId;
  final String sourceId;
  final String kind;
  final sc.EvidenceSource evidenceSource;
  final String provenance;
  final String? excerpt;
}

class AuditContext {
  const AuditContext({
    required this.sector,
    required this.timezone,
    required this.newId,
    required this.nowIso,
    this.brand,
  });

  final String? sector;
  final BrandContext? brand;
  final String timezone;
  final String Function() newId;
  final String nowIso;
}

Field<String> _capture(TextCapture c) =>
    c.absent ? const Field.of(null) : (c.value.trim().isEmpty ? const Field.absent() : Field.of(c.value.trim()));

bool? _tri(TriState t) => switch (t) {
  TriState.unknown => null,
  TriState.yes => true,
  TriState.no => false,
};

/// Données du moteur d'audit construites à partir de la saisie (parité avec toAuditData en TypeScript).
({AuditData data, List<DraftSource> sources}) toAuditData(AuditDraft d, AuditContext ctx) {
  final sources = <DraftSource>[];
  final platformLabel = d.platform?.label ?? 'réseau non précisé';
  final date = ctx.nowIso.substring(0, 10);

  SourceRef ref(sc.EvidenceSource source, String kind, String provenance, String? excerpt) {
    final evidenceId = ctx.newId();
    sources.add(
      DraftSource(
        evidenceId: evidenceId,
        sourceId: ctx.newId(),
        kind: kind,
        evidenceSource: source,
        provenance: provenance,
        excerpt: excerpt,
      ),
    );
    return SourceRef(evidenceId, source);
  }

  ProfileData? profile;
  if (d.profileEnabled) {
    final t = d.profileText;
    final bio = _capture(t['bio']!);
    final links = _capture(t['links']!);
    final screenshot = d.profileSource == sc.EvidenceSource.screenshot;
    final api = d.profileSource == sc.EvidenceSource.api;
    profile = ProfileData(
      ref(
        d.profileSource,
        screenshot ? 'import' : (api ? 'api' : 'manual_entry'),
        'Profil $platformLabel relevé le $date (${screenshot ? 'capture' : (api ? 'API officielle' : 'saisie')}'
        '${d.profileImportLabel == null ? ')' : ' ; ${d.profileImportLabel})'}',
        bio.value != null ? 'Bio : ${bio.value!.length > 900 ? bio.value!.substring(0, 900) : bio.value!}' : null,
      ),
      name: _capture(t['name']!),
      bio: bio,
      category: _capture(t['category']!),
      contactText: _capture(t['contactText']!),
      location: _capture(t['location']!),
      hours: _capture(t['hours']!),
      links: !links.present
          ? const Field.absent()
          : Field.of(links.value?.split(RegExp(r'\s+')).where((l) => l.isNotEmpty).toList()),
      photoPresent: _tri(d.profileFlagValues['photoPresent']!),
      coverPresent: _tri(d.profileFlagValues['coverPresent']!),
      servicesDescribed: _tri(d.profileFlagValues['servicesDescribed']!),
      catalogPresent: _tri(d.profileFlagValues['catalogPresent']!),
      reviewsPresent: _tri(d.profileFlagValues['reviewsPresent']!),
      faqPresent: _tri(d.profileFlagValues['faqPresent']!),
      conversionPathPresent: _tri(d.profileFlagValues['conversionPathPresent']!),
    );
  }

  AccountData? account;
  if (d.accountEnabled) {
    final export = d.accountSource == sc.EvidenceSource.export;
    final api = d.accountSource == sc.EvidenceSource.api;
    account = AccountData(
      ref(
        d.accountSource,
        export ? 'import' : (api ? 'api' : 'manual_entry'),
        'Statistiques du compte $platformLabel, ${d.periodStart} → ${d.periodEnd} '
        '(${export ? 'export' : (api ? 'API officielle' : 'saisie')})'
        '${d.accountImportLabel == null ? '' : ' (${d.accountImportLabel})'}',
        null,
      ),
      followersStart: parseFrenchNumber(d.followersStart),
      followersEnd: parseFrenchNumber(d.followersEnd),
      reach: parseFrenchNumber(d.accountReach),
      interactions: parseFrenchNumber(d.interactions),
    );
  }

  PostsData? posts;
  if (d.postsEnabled && d.posts.isNotEmpty) {
    final export = d.postsSource == sc.EvidenceSource.export;
    posts = PostsData(
      ref(
        d.postsSource,
        export ? 'import' : (d.postsSource == sc.EvidenceSource.api ? 'api' : 'manual_entry'),
        '${d.posts.length} publication(s) $platformLabel, ${d.postsComplete ? 'liste complète' : 'échantillon'} de la période'
        '${d.postsImportLabel == null ? '' : ' (${d.postsImportLabel})'}',
        null,
      ),
      complete: d.postsComplete,
      items: [
        for (final p in d.posts)
          PostRecord(
            an.PostInput(
              id: p.key,
              publishedAtMs: p.date.isEmpty ? null : zonedToUtcMs(p.date, p.time, ctx.timezone),
              format: p.format,
              metrics: an.PostMetrics(
                reactions: parseFrenchNumber(p.reactions),
                comments: parseFrenchNumber(p.comments),
                shares: parseFrenchNumber(p.shares),
                saves: parseFrenchNumber(p.saves),
                reach: parseFrenchNumber(p.reach),
              ),
            ),
            caption: p.caption.trim().isEmpty ? null : p.caption.trim(),
          ),
      ],
    );
  }

  final keywords = d.keywords
      .split(RegExp(r'[,;\n]'))
      .map((k) => k.trim())
      .where((k) => k.isNotEmpty)
      .take(30)
      .toList();
  // Visuels publiés : mesures du moteur visuel faites sur l'appareil ; capture d'écran par prudence (parité Web).
  final images = !d.imagesUsed
      ? const <ImageData>[]
      : [
          for (final i in d.images)
            ImageData(
              ref(
                sc.EvidenceSource.screenshot,
                'import',
                'Visuel « ${i.name.length > 200 ? i.name.substring(0, 200) : i.name} », ${i.width} × ${i.height} px '
                    '(SHA-256 ${i.sha256.substring(0, 12)}…)',
                null,
              ),
              brandCoverage: i.brandCoverage,
              darkClipping: i.darkClipping,
              lightClipping: i.lightClipping,
              formats: [for (final f in i.formats) ImageFormat(f.platform, f.meetsRecommendedSize)],
            ),
        ];

  // Kit de marque : nom de marque saisi, couleurs et polices renseignées (une liste vide n'est pas une absence constatée).
  final kit = ctx.brand;
  final brand = kit != null && (kit.name != null || kit.colors.isNotEmpty || kit.fonts.isNotEmpty)
      ? BrandData(
          ref(sc.EvidenceSource.manualEntry, 'manual_entry', 'Kit de marque de l’espace', null),
          name: kit.name,
          colors: kit.colors.isEmpty ? null : [...kit.colors],
          fonts: kit.fonts.isEmpty ? null : [...kit.fonts],
        )
      : null;

  // Objectifs chiffrés : déclarés à la saisie ; « aucun » est un constat (REGULARITY_010), le vide reste N/D.
  ObjectivesData? objectives;
  if (objectiveAuditTypes.contains(d.type)) {
    final values = {for (final f in objectiveFields) f: parseFrenchNumber(d.objectives[f]!)};
    if (d.objectivesNone) {
      objectives = ObjectivesData(
        ref(
          sc.EvidenceSource.manualEntry,
          'manual_entry',
          'Objectifs déclarés à la saisie : aucun objectif chiffré défini',
          null,
        ),
      );
    } else if (values.values.any((v) => v != null)) {
      objectives = ObjectivesData(
        ref(sc.EvidenceSource.manualEntry, 'manual_entry', 'Objectifs chiffrés déclarés à la saisie', null),
        postsPerWeek: values['postsPerWeek'],
        engagementRateReach: values['engagementRateReach'],
        engagementRateFollowers: values['engagementRateFollowers'],
      );
    }
  }

  // Zones de texte des visuels : indiquées par l'utilisateur, contraste mesuré sur l'appareil (VISUAL_007, ADR-0043).
  final textRegions = !d.imagesUsed
      ? const <TextRegionData>[]
      : [
          for (final i in d.images)
            for (final (n, r) in i.textRegions.indexed)
              TextRegionData(
                ref(
                  sc.EvidenceSource.screenshot,
                  'import',
                  'Zone de texte ${n + 1} du visuel « ${i.name.length > 200 ? i.name.substring(0, 200) : i.name} » '
                      '(${r.width} × ${r.height} px à ${r.x}, ${r.y}), contraste mesuré sur l’appareil',
                  null,
                ),
                ratio: r.ratio,
                separable: r.separable,
              ),
        ];

  final startMs = zonedToUtcMs(d.periodStart, '12:00', ctx.timezone) ?? 0;
  return (
    data: AuditData(
      type: d.type,
      platform: d.platform?.label,
      sector: ctx.sector,
      period: an.Period(start: d.periodStart, end: d.periodEnd),
      utcOffsetMinutes: offsetMinutesAt(ctx.timezone, startMs),
      keywords: keywords,
      brand: brand,
      profile: profile,
      account: account,
      posts: posts,
      images: images,
      textRegions: textRegions,
      objectives: objectives,
    ),
    sources: sources,
  );
}
