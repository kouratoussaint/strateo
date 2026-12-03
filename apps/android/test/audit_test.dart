import 'dart:convert';
import 'dart:io';

import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:pdf/widgets.dart' as pw;
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/audit/describe.dart';
import 'package:strateo_app/audit/draft.dart';
import 'package:strateo_app/audit/numbers.dart';
import 'package:strateo_app/audit/payload.dart';
import 'package:strateo_app/audit/text_regions.dart';
import 'package:strateo_app/audit/time.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/social_search.dart';
import 'package:strateo_app/imports/file_source.dart';
import 'package:strateo_app/imports/ocr.dart';
import 'package:strateo_app/imports/pdf.dart' show PdfErrorKind;
import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'support/fakes.dart';

sc.Framework framework() => sc.Framework.fromJson(
  jsonDecode(File('../../frameworks/reference.json').readAsStringSync()) as Map<String, Object?>,
);

var _n = 0;
AuditContext ctx([String tz = 'Africa/Ouagadougou', BrandContext? brand]) => AuditContext(
  sector: 'mode',
  brand: brand,
  timezone: tz,
  newId: () => '00000000-0000-4000-8000-${(++_n).toString().padLeft(12, '0')}',
  nowIso: '2026-12-02T10:00:00.000Z',
);

AuditDraft draft() =>
    AuditDraft(type: 'full', platform: Platform.instagram, periodStart: '2026-11-01', periodEnd: '2026-11-30')
      ..attested = true;

Finder field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
);

Future<void> reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(finder, 300, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(finder.last);
  await tester.pumpAndSettle();
}

Future<void> tapText(WidgetTester tester, String text) async {
  await reveal(tester, find.text(text));
  await tester.tap(find.text(text).last);
  await tester.pumpAndSettle();
}

Future<void> enter(WidgetTester tester, String label, String value) async {
  await reveal(tester, field(label));
  await tester.enterText(field(label), value);
  await tester.pump();
}

Future<void> choose(WidgetTester tester, String dropdownLabel, String option) async {
  final dropdown = find.byWidgetPredicate(
    (w) => w is DropdownButtonFormField<String> && w.decoration.labelText == dropdownLabel,
  );
  await tester.ensureVisible(dropdown);
  await tester.pumpAndSettle();
  await tester.tap(dropdown);
  await tester.pumpAndSettle();
  await tester.tap(find.text(option).last);
  await tester.pumpAndSettle();
}

/// Liste déroulante de n'importe quel type de valeur, repérée par son libellé.
Future<void> chooseAny(WidgetTester tester, String dropdownLabel, String option) async {
  final dropdown = find.byWidgetPredicate(
    (w) => w is DropdownButtonFormField && w.decoration.labelText == dropdownLabel,
  );
  await tester.ensureVisible(dropdown);
  await tester.pumpAndSettle();
  await tester.tap(dropdown);
  await tester.pumpAndSettle();
  await tester.tap(find.text(option).last);
  await tester.pumpAndSettle();
}

/// Visuel carré 1080 px : moitié bleu nuit, moitié blanc (couleurs du kit de marque du test).
Uint8List squareImage() {
  final image = img.Image(width: 1080, height: 1080);
  img.fillRect(image, x1: 0, y1: 0, x2: 1079, y2: 539, color: img.ColorRgb8(4, 27, 61));
  img.fillRect(image, x1: 0, y1: 540, x2: 1079, y2: 1079, color: img.ColorRgb8(255, 255, 255));
  return img.encodePng(image);
}

void main() {
  group('fuseaux, nombres, justifications', () {
    test('décalages : Afrique sans heure d’été, Europe et Canada avec', () {
      expect(offsetMinutesAt('Africa/Ouagadougou', DateTime.utc(2026, 7, 1).millisecondsSinceEpoch), 0);
      expect(offsetMinutesAt('Africa/Douala', DateTime.utc(2026, 7, 1).millisecondsSinceEpoch), 60);
      expect(offsetMinutesAt('Europe/Paris', DateTime.utc(2026, 1, 15).millisecondsSinceEpoch), 60);
      expect(offsetMinutesAt('Europe/Paris', DateTime.utc(2026, 7, 1).millisecondsSinceEpoch), 120);
      expect(offsetMinutesAt('Europe/Paris', DateTime.utc(2026, 3, 29, 0, 59).millisecondsSinceEpoch), 60);
      expect(offsetMinutesAt('Europe/Paris', DateTime.utc(2026, 3, 29, 1).millisecondsSinceEpoch), 120);
      expect(offsetMinutesAt('Europe/Paris', DateTime.utc(2026, 10, 25, 1).millisecondsSinceEpoch), 60);
      expect(offsetMinutesAt('America/Toronto', DateTime.utc(2026, 1, 15).millisecondsSinceEpoch), -300);
      expect(offsetMinutesAt('America/Toronto', DateTime.utc(2026, 3, 8, 7).millisecondsSinceEpoch), -240);
      expect(offsetMinutesAt('America/Toronto', DateTime.utc(2026, 11, 1, 6).millisecondsSinceEpoch), -300);
      expect(offsetMinutesAt('Mars/Olympus', 0), 0);
      expect(isKnownZone('Africa/Dakar'), isTrue);
    });

    test('heure locale → UTC, dates civiles (mêmes résultats que le Web)', () {
      expect(
        zonedToUtcMs('2026-11-15', '18:30', 'Africa/Ouagadougou'),
        DateTime.utc(2026, 11, 15, 18, 30).millisecondsSinceEpoch,
      );
      expect(zonedToUtcMs('2026-07-01', '12:00', 'Europe/Paris'), DateTime.utc(2026, 7, 1, 10).millisecondsSinceEpoch);
      expect(zonedToUtcMs('2026-01-15', '12:00', 'Europe/Paris'), DateTime.utc(2026, 1, 15, 11).millisecondsSinceEpoch);
      expect(zonedToUtcMs('2026-02-30', '12:00', 'Africa/Dakar'), isNull);
      expect(zonedToUtcMs('2026-11-15', '25:00', 'Africa/Dakar'), isNull);
      expect(zonedToUtcMs('2026-11-15', '', 'Africa/Dakar'), DateTime.utc(2026, 11, 15, 12).millisecondsSinceEpoch);
      expect(todayIn('Africa/Abidjan', DateTime.utc(2026, 12, 2, 23, 30).millisecondsSinceEpoch), '2026-12-02');
      expect(addDays('2026-12-02', -29), '2026-11-03');
    });

    test('nombres saisis en français ; vide = non relevé', () {
      expect(parseFrenchNumber('1 500'), 1500);
      expect(parseFrenchNumber('1 234 567'), 1234567);
      expect(parseFrenchNumber('12,5'), 12.5);
      expect(parseFrenchNumber(' '), isNull);
      expect(parseFrenchNumber('-3')!.isNaN, isTrue);
      expect(isInvalidNumber('douze'), isTrue);
    });

    test('justifications identiques au Web', () {
      expect(
        describeReason(const rec.Reason('fact', 'x', 'Part avec appel', 'lt', 30, 12.5, 'percent')),
        'Part avec appel : 12,5 % (inférieur à 30 %)',
      );
      expect(
        describeReason(const rec.Reason('fact', 'x', 'Taux', 'gte', 2, null, 'percent')),
        'Taux : N/D (au moins 2 %)',
      );
      String? j(String status, String origin, List<String> missing, String method, [String? note]) => justificationOf(
        status: status,
        origin: origin,
        reasons: const [],
        note: note ?? 'Grille : 0 / 50 / 100.',
        missing: missing,
        method: method,
      );
      expect(
        j('unavailable', 'none', ['profile.bio_present'], 'algorithmic'),
        'Données manquantes pour le noter : « Biographie présente ».',
      );
      expect(j('unavailable', 'none', [], 'manual'), startsWith('Évaluation humaine nécessaire'));
      expect(j('unavailable', 'none', [], 'algorithmic'), 'Les données fournies ne suffisent pas à noter ce critère.');
      expect(j('not_applicable', 'none', [], 'algorithmic'), isNull);
      expect(j('evaluated', 'assessment', [], 'manual', 'Ton cohérent.'), 'Ton cohérent.');
    });

    test('le référentiel embarqué est identique à celui du dépôt', () {
      expect(
        File('assets/frameworks/reference.json').readAsStringSync(),
        File('../../frameworks/reference.json').readAsStringSync(),
      );
    });
  });

  group('saisie → moteur → enregistrement', () {
    test('vide = non relevé, absence cochée = relevé vide, trois états', () {
      final d = draft();
      d.profileText['name']!.value = ' Maison Lysa ';
      d.profileText['bio']!.absent = true;
      d.profileFlagValues['photoPresent'] = TriState.yes;
      d.profileFlagValues['reviewsPresent'] = TriState.no;
      final (:data, :sources) = toAuditData(d, ctx());
      final p = data.profile!;
      expect((p.name.present, p.name.value), (true, 'Maison Lysa'));
      expect((p.bio.present, p.bio.value), (true, null));
      expect(p.category.present, isFalse);
      expect((p.photoPresent, p.reviewsPresent, p.coverPresent), (true, false, null));
      expect(data.account, isNull);
      expect(sources.single.evidenceId, p.ref.id);
    });

    test('statistiques, publications et fuseau de l’espace', () {
      final d = draft()
        ..profileEnabled = false
        ..accountEnabled = true
        ..accountSource = sc.EvidenceSource.export
        ..followersStart = '1 000'
        ..followersEnd = '1 250'
        ..postsEnabled = true
        ..postsComplete = true;
      d.posts.add(
        PostDraft('p1')
          ..date = '2026-11-10'
          ..time = '19:00'
          ..reactions = '45',
      );
      final (:data, :sources) = toAuditData(d, ctx('Europe/Paris'));
      expect((data.account!.followersStart, data.account!.reach), (1000, null));
      expect(data.posts!.items.single.post.publishedAtMs, DateTime.utc(2026, 11, 10, 18).millisecondsSinceEpoch);
      expect(data.posts!.items.single.post.metrics.reactions, 45);
      expect(data.posts!.items.single.post.metrics.comments, isNull);
      expect(data.utcOffsetMinutes, 60);
      expect(sources.map((s) => s.kind), ['import', 'manual_entry']);
    });

    test('contrôles avant analyse', () {
      final d = draft()
        ..attested = false
        ..periodStart = '2026-11-30'
        ..periodEnd = '2026-11-01'
        ..profileEnabled = false
        ..accountEnabled = true
        ..accountReach = 'beaucoup'
        ..postsEnabled = true;
      d.posts.add(
        PostDraft('x')
          ..date = '2026-12-15'
          ..saves = '-1',
      );
      expect(validateDraft(d).map((i) => i.field), [
        'period',
        'account.reach',
        'posts.0.date',
        'posts.0.saves',
        'attested',
      ]);
      expect(validateDraft(draft()), isEmpty);
    });

    test('charge utile cohérente avec la base', () {
      final f = framework();
      final d = draft();
      d.profileText['name']!.value = 'Maison Lysa';
      d.profileText['bio']!.value = 'Pagnes tissés à Ouagadougou';
      d.profileFlagValues['photoPresent'] = TriState.yes;
      final (:data, :sources) = toAuditData(d, ctx());
      final result = runCoreAudit(f, data);
      final payload = toSavePayload(
        auditId: 'a1',
        workspaceId: 'w1',
        draft: d,
        sources: sources,
        result: result,
        framework: f,
        capturedAtIso: '2026-12-02T10:00:00Z',
      );
      final evidence = {for (final e in payload['evidence']! as List) (e as Map)['id']};
      final criteria = (payload['criteria']! as List).cast<Map<String, Object?>>();
      expect(criteria, hasLength(80));
      for (final c in criteria) {
        if (c['status'] == 'evaluated') {
          expect(c['score'], isNotNull);
          expect((c['evidence_ids']! as List), isNotEmpty);
          expect(c['method'], 'algorithmic');
        } else {
          expect(c['score'], isNull);
        }
        for (final id in c['evidence_ids']! as List) {
          expect(evidence, contains(id));
        }
      }
      expect(criteria.any((c) => c['status'] == 'evaluated'), isTrue);
      // Justification (ADR-0054) : ce qui a été observé ou ce qui manque, jamais la grille de notation ni un code interne.
      final notes = {for (final s in coreScoring.specs) s.note};
      for (final c in criteria.where((c) => c['status'] != 'not_applicable')) {
        final text = c['justification'] as String?;
        expect(text, isNotNull, reason: c['criterion_id'] as String?);
        expect(notes.contains(text), isFalse, reason: text);
        expect(text, isNot(matches(RegExp(r'[A-Z]+_\d{3}'))));
        if (c['status'] == 'unavailable' && (c['missing']! as List).isNotEmpty) {
          expect(text, startsWith('Données manquantes pour le noter : « '));
        }
        if (c['status'] == 'evaluated') expect(c['missing'], isEmpty);
      }
      expect(payload['platform'], 'Instagram');
      expect((payload['score']! as Map)['engine_version'], engineVersion);
      expect(jsonEncode(payload), isA<String>());
    });
  });

  group('visuels publiés et kit de marque (ADR-0035)', () {
    ImageDraft image(int i, {double? brandCoverage = 80, int width = 1080, int height = 1080}) => ImageDraft(
      key: 'v$i',
      name: 'visuel-$i.jpg',
      sha256: ('$i' * 64).substring(0, 64),
      width: width,
      height: height,
      brandCoverage: brandCoverage,
      darkClipping: 0,
      lightClipping: 0,
      formats: const [(platform: 'Instagram', meetsRecommendedSize: true)],
    );

    test(
      'visuels → mesures du moteur (capture par prudence), kit de marque → couleurs et polices ; critères notés',
      () {
        final d = draft()
          ..type = 'visual'
          ..profileEnabled = false;
        d.images.addAll([image(1), image(2, brandCoverage: 60, width: 500, height: 500)]);
        final (:data, :sources) = toAuditData(
          d,
          ctx('Africa/Ouagadougou', const BrandContext(name: 'Maison Lysa', colors: ['#041B3D'], fonts: [])),
        );
        expect(data.images, hasLength(2));
        final first = data.images.first;
        expect(first.ref.source, sc.EvidenceSource.screenshot);
        expect(first.brandCoverage, 80);
        expect([for (final f in first.formats) (f.platform, f.meetsRecommendedSize)], [('Instagram', true)]);
        expect(data.brand!.ref.source, sc.EvidenceSource.manualEntry);
        expect(data.brand!.name, 'Maison Lysa');
        expect(data.brand!.colors, ['#041B3D']);
        // Liste de polices vide : non renseignée (N/D), jamais « absente ».
        expect(data.brand!.fonts, isNull);
        expect(
          sources.where(
            (s) => s.kind == 'import' && s.provenance.startsWith('Visuel « visuel-1.jpg », 1080 × 1080 px'),
          ),
          hasLength(1),
        );
        expect(sources.every((s) => !RegExp(r'[0-9a-f]{64}').hasMatch(s.provenance)), isTrue);

        final result = runCoreAudit(framework(), data);
        CriterionEvaluation status(String id) => result.criteria.singleWhere((c) => c.criterionId == id);
        expect((status('VISUAL_009').status, status('VISUAL_009').score), ('evaluated', 100));
        expect((status('VISUAL_001').status, status('VISUAL_001').score), ('evaluated', 75));
        expect(status('VISUAL_003').status, 'evaluated');
      },
    );

    test('zones de texte indiquées (ADR-0043) : VISUAL_007 noté ; uniformes ignorées ; rien hors périmètre', () {
      TextRegionDraft z(String key, double ratio, {bool separable = true}) =>
          TextRegionDraft(key: key, x: 10, y: 20, width: 300, height: 80, ratio: ratio, separable: separable);
      final d = draft()
        ..type = 'visual'
        ..profileEnabled = false;
      d.images.addAll([
        image(1).withTextRegions([z('a', 7.1), z('b', 3.2)]),
        image(2).withTextRegions([z('c', 1, separable: false)]),
        image(3),
      ]);
      final (:data, :sources) = toAuditData(d, ctx());
      expect(data.textRegions, hasLength(3));
      expect(
        (data.textRegions[1].ref.source, data.textRegions[1].ratio, data.textRegions[1].separable),
        (sc.EvidenceSource.screenshot, 3.2, true),
      );
      expect(
        sources.map((s) => s.provenance),
        contains('Zone de texte 2 du visuel « visuel-1.jpg » (300 × 80 px à 10, 20), contraste mesuré sur l’appareil'),
      );
      final result = runCoreAudit(framework(), data);
      final visual7 = result.criteria.singleWhere((c) => c.criterionId == 'VISUAL_007');
      // 1 zone mesurable sur 2 sous 4,5:1 (50 %) : palier 50 (parité Web).
      expect((visual7.status, visual7.score), ('evaluated', 50));

      final textOnly = draft()..type = 'text';
      textOnly.images.add(image(1).withTextRegions([z('a', 2)]));
      expect(toAuditData(textOnly, ctx()).data.textRegions, isEmpty);
    });

    test(
      'kit vide ou absent : aucun contexte de marque ; visuels ignorés hors périmètre ; visuels seuls suffisent',
      () {
        final empty = toAuditData(
          draft(),
          ctx('Africa/Ouagadougou', const BrandContext(name: null, colors: [], fonts: [])),
        );
        expect(empty.data.brand, isNull);
        // Nom de marque saisi seul (ADR-0054) : comparé au nom du profil ; sans nom saisi, aucune comparaison.
        final named = toAuditData(
          draft(),
          ctx('Africa/Ouagadougou', const BrandContext(name: 'Maison Lysa', colors: [], fonts: [])),
        );
        expect(named.data.brand?.name, 'Maison Lysa');
        expect(named.data.brand?.colors, isNull);
        final unnamed = toAuditData(
          draft(),
          ctx('Africa/Ouagadougou', const BrandContext(name: null, colors: ['#041B3D'], fonts: [])),
        );
        expect(unnamed.data.brand?.name, isNull);
        final textOnly = draft()..type = 'text';
        textOnly.images.add(image(1));
        expect(toAuditData(textOnly, ctx()).data.images, isEmpty);
        expect(toAuditData(textOnly, ctx()).sources.where((s) => s.provenance.startsWith('Visuel')), isEmpty);
        final onlyImages = draft()
          ..type = 'visual'
          ..profileEnabled = false;
        expect(validateDraft(onlyImages).map((i) => i.field), ['data']);
        onlyImages.images.add(image(1));
        expect(validateDraft(onlyImages), isEmpty);
      },
    );
  });

  group('objectifs chiffrés', () {
    // 8 publications datées (liste complète) sur novembre ; statistiques du compte de la période (parité Web).
    AuditDraft withData({Map<String, String> objectives = const {}, bool none = false}) {
      final d = draft()
        ..accountEnabled = true
        ..followersStart = '1 000'
        ..followersEnd = '1 250'
        ..accountReach = '10 000'
        ..interactions = '320'
        ..postsEnabled = true
        ..postsComplete = true
        ..objectivesNone = none;
      for (final (i, day) in [2, 5, 9, 12, 16, 19, 23, 26].indexed) {
        d.posts.add(
          PostDraft('p$i')
            ..date = '2026-11-${day.toString().padLeft(2, '0')}'
            ..time = '18:00',
        );
      }
      d.objectives.addAll(objectives);
      return d;
    }

    ({CriterionEvaluation r001, CriterionEvaluation r010, CriterionEvaluation e001}) scores(AuditDraft d) {
      final result = runCoreAudit(framework(), toAuditData(d, ctx()).data);
      CriterionEvaluation of(String id) => result.criteria.singleWhere((c) => c.criterionId == id);
      return (r001: of('REGULARITY_001'), r010: of('REGULARITY_010'), e001: of('ENGAGEMENT_001'));
    }

    test('objectifs déclarés : fréquence et engagement rapportés à l’objectif, objectifs définis', () {
      final d = withData(objectives: {'postsPerWeek': '2', 'engagementRateReach': '4'});
      final (:data, :sources) = toAuditData(d, ctx());
      expect(data.objectives!.ref.source, sc.EvidenceSource.manualEntry);
      expect((data.objectives!.postsPerWeek, data.objectives!.engagementRateReach), (2, 4));
      expect(data.objectives!.engagementRateFollowers, isNull);
      expect([for (final x in sources) x.provenance], contains('Objectifs chiffrés déclarés à la saisie'));
      final s = scores(d);
      expect((s.r001.status, s.r001.score), ('evaluated', 75));
      expect((s.e001.status, s.e001.score), ('evaluated', 75));
      expect((s.r010.status, s.r010.score), ('evaluated', 100));
    });

    test('« aucun objectif » est un constat (0) ; champs vides : non renseignés (N/D) ; hors périmètre : ignorés', () {
      final none = scores(withData(none: true, objectives: {'postsPerWeek': '2'}));
      expect((none.r010.status, none.r010.score), ('evaluated', 0));
      expect(none.r001.status, 'unavailable');
      final empty = withData();
      expect(toAuditData(empty, ctx()).data.objectives, isNull);
      expect(scores(empty).r010.status, 'unavailable');
      final text = withData(objectives: {'postsPerWeek': '2'})..type = 'text';
      expect(toAuditData(text, ctx()).data.objectives, isNull);
      expect(objectiveAuditTypes, {'full', 'performance', 'prospect'});
    });

    test('contrôles : objectif supérieur à 0, 100 publications par semaine au plus', () {
      List<String> fields(AuditDraft d) => [
        for (final i in validateDraft(d))
          if (i.field.startsWith('objectives.')) i.field,
      ];
      expect(
        fields(
          withData(
            objectives: {'postsPerWeek': '0', 'engagementRateReach': 'beaucoup', 'engagementRateFollowers': '2,5'},
          ),
        ),
        ['objectives.postsPerWeek', 'objectives.engagementRateReach'],
      );
      expect(fields(withData(objectives: {'postsPerWeek': '150'})), ['objectives.postsPerWeek']);
      expect(fields(withData(none: true, objectives: {'postsPerWeek': '0'})), isEmpty);
    });
  });

  group('textes d’un PDF (ADR-0036)', () {
    final sha = 'abcdef0123456789' * 4;

    test('bio et légendes versées dans la saisie : source « saisie », provenance avec le fichier, mesures N/D', () {
      final d = draft()..profileSource = sc.EvidenceSource.screenshot;
      var k = 0;
      applyPdfTexts(
        d,
        PdfTextsChoice(
          bio: '  Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !  ',
          captions: const [
            (text: 'Nouvelle collection #wax', date: '2026-11-03'),
            (text: '   ', date: ''),
            (text: 'Livraison offerte', date: ''),
          ],
          fileName: 'plaquette.pdf',
          sha256: sha,
        ),
        (_) => 'pdf-${++k}',
      );
      expect(d.profileSource, sc.EvidenceSource.manualEntry);
      expect(d.profileText['bio']!.value, 'Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !');
      expect(d.profileImportLabel, 'bio tirée du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345');
      expect(d.postsEnabled, isTrue);
      expect(d.postsSource, sc.EvidenceSource.manualEntry);
      expect(d.postsImportLabel, 'légendes tirées du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345');
      expect(
        [for (final p in d.posts) '${p.key}|${p.caption}|${p.format.wire}|${p.date}|${p.reach}'],
        ['pdf-1|Nouvelle collection #wax|other|2026-11-03|', 'pdf-2|Livraison offerte|other||'],
      );
      // Sans date, une publication n'est pas analysée : signalée à la vérification.
      expect(undatedPosts(d), 1);

      final (:data, :sources) = toAuditData(d, ctx());
      expect(data.profile!.bio.value, 'Pagnes tissés à Ouagadougou.\nCommandez sur WhatsApp !');
      expect([for (final p in data.posts!.items) p.caption], ['Nouvelle collection #wax', 'Livraison offerte']);
      expect(data.posts!.items[1].post.publishedAtMs, isNull);
      final provenances = [for (final s in sources) s.provenance];
      expect(
        provenances,
        contains(
          'Profil Instagram relevé le 2026-12-02 (saisie ; bio tirée du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345)',
        ),
      );
      expect(
        provenances,
        contains(
          '2 publication(s) Instagram, échantillon de la période '
          '(légendes tirées du PDF « plaquette.pdf », empreinte SHA-256 abcdef012345)',
        ),
      );
      expect(sources.every((s) => s.evidenceSource == sc.EvidenceSource.manualEntry), isTrue);
      // Légende datée analysée : mot-dièse présent dans la seule publication de la période → SEO_004 noté.
      final seo = runCoreAudit(framework(), data).criteria.singleWhere((c) => c.criterionId == 'SEO_004');
      expect((seo.status, seo.score), ('evaluated', 75));
    });

    test('publications importées d’un export puis complétées par un PDF : trace des deux fichiers ; rien retenu : rien ne change', () {
      final d = draft()
        ..postsEnabled = true
        ..postsSource = sc.EvidenceSource.export
        ..postsComplete = true
        ..postsImportLabel = 'export « pubs.csv », empreinte SHA-256 0123456789ab';
      d.posts.add(PostDraft('a')..date = '2026-11-03');
      applyPdfTexts(
        d,
        PdfTextsChoice(bio: null, captions: const [(text: 'Promo', date: '')], fileName: 'p.pdf', sha256: sha),
        (_) => 'pdf-x',
      );
      expect(d.postsSource, sc.EvidenceSource.manualEntry);
      expect(
        d.postsImportLabel,
        'export « pubs.csv », empreinte SHA-256 0123456789ab, puis modifié à la saisie ; '
        'légendes tirées du PDF « p.pdf », empreinte SHA-256 abcdef012345',
      );
      expect(d.posts, hasLength(2));
      expect(d.profileImportLabel, isNull);

      final untouched = draft();
      applyPdfTexts(
        untouched,
        PdfTextsChoice(bio: '  ', captions: const [(text: ' ', date: '2026-11-04')], fileName: 'p.pdf', sha256: sha),
        (_) => 'x',
      );
      expect((untouched.postsEnabled, untouched.posts.length, untouched.profileImportLabel), (false, 0, null));
      expect(textAuditTypes, {'full', 'profile', 'text', 'prospect'});
    });
  });

  group('parcours', () {
    Future<Fakes> start(WidgetTester tester, {bool archived = false}) async {
      tester.view.physicalSize = const Size(412 * 3, 915 * 3);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, name: 'Maison Lysa');
      if (archived) f.workspaces.rows.single.update(archived: true);
      f.auth.restore(account);
      await tester.pumpWidget(StrateoApp(services: f.services));
      await tester.pumpAndSettle();
      return f;
    }

    testWidgets('saisie, analyse sur l’appareil, enregistrement sans doublon, résultat', (tester) async {
      final f = await start(tester);
      await tapText(tester, 'Maison Lysa');
      expect(find.text('Aucun audit pour cet espace.'), findsOneWidget);
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      expect(find.text('Étape 1 sur 4'), findsOneWidget);
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await enter(tester, 'Nom affiché du profil', 'Maison Lysa');
      await enter(tester, 'Bio ou description', 'Pagnes tissés à Ouagadougou. Commandez sur WhatsApp.');
      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Analyser');
      expect(find.textContaining('Confirmez que les données proviennent de sources autorisées.'), findsOneWidget);
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      expect(find.text('Résultat de l’analyse'), findsOneWidget);

      // Erreur du serveur (le réseau perdu est traité par la file d'attente, voir offline_test.dart).
      f.audits.failNext = DataErrorKind.unknown;
      await tapText(tester, 'Enregistrer l’audit');
      expect(find.textContaining('réessayer sans risque de doublon'), findsOneWidget);
      await tapText(tester, 'Enregistrer l’audit');
      expect(f.audits.saveCalls, hasLength(2));
      expect(f.audits.saveCalls[0]['id'], f.audits.saveCalls[1]['id']);
      expect(f.audits.saved, hasLength(1));
      // Fin d'audit : double vibration légère (activée par défaut), aucun son (désactivés par défaut).
      expect(f.feedback.vibrations, [true]);
      expect(f.feedback.played, isEmpty);
      expect(find.text('Audit complet'), findsOneWidget);
      expect(find.text('Stratéo Score'), findsOneWidget);
      await reveal(tester, find.textContaining('Priorités ('));
      await reveal(tester, find.text('Critères analysés'));
      expect(find.text('Critères analysés'), findsOneWidget);
      // Critères N/D regroupés, avec ce qui manque (ADR-0054) ; aucun code interne affiché.
      await reveal(tester, find.textContaining('Non évalué faute de données'));
      await tester.tap(find.textContaining('Non évalué faute de données'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Données manquantes pour le noter : « ', skipOffstage: false), findsWidgets);
      expect(find.textContaining(RegExp(r'[A-Z]+_\d{3}'), skipOffstage: false), findsNothing);
      await reveal(tester, find.text('Sources et limites'));
      expect(find.textContaining('sans intelligence artificielle'), findsOneWidget);
    });

    testWidgets('audit visuel : visuels analysés sur l’appareil avec le kit de marque (ADR-0035)', (tester) async {
      final f = await start(tester);
      final ws = f.workspaces.rows.single.summary;
      f.brand.kits[ws.id] = const BrandKit(palette: ['#041B3D', '#FFFFFF'], fonts: ['Inter']);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await choose(tester, 'Type d’audit', 'Visuel');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await reveal(tester, find.text('Visuels publiés'));
      expect(find.text('0 sur 20 au plus'), findsOneWidget);
      expect(find.textContaining('Comparaison aux couleurs du kit de marque'), findsOneWidget);

      f.fileSource.next = PickedFile('carre.jpg', squareImage());
      await tapText(tester, 'Ajouter un visuel');
      expect(find.text('carre.jpg'), findsOneWidget);
      expect(find.text('Format et taille recommandés'), findsOneWidget);
      expect(find.textContaining(RegExp(r'couleurs de marque : 100\s%')), findsOneWidget);
      // Même fichier : refusé ; fichier illisible : message clair, la liste est intacte.
      await tapText(tester, 'Ajouter un visuel');
      expect(find.textContaining('« carre.jpg » est déjà dans la liste.'), findsOneWidget);
      f.fileSource.next = PickedFile('illisible.png', Uint8List.fromList([1, 2, 3]));
      await tapText(tester, 'Ajouter un visuel');
      expect(find.textContaining('« illisible.png » : Ce fichier n’a pas pu être lu comme une image'), findsOneWidget);
      expect(find.text('1 sur 20 au plus'), findsOneWidget);
      expect(f.fileSource.requested.last, ['png', 'jpg', 'jpeg', 'webp']);

      await tapText(tester, 'Vérifier');
      expect(find.text('Visuels : 1 analysé sur cet appareil · kit de marque pris en compte'), findsOneWidget);
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      await tapText(tester, 'Enregistrer l’audit');
      final saved = f.audits.saveCalls.single;
      expect(saved['type'], 'visual');
      final provenances = [for (final s in saved['sources']! as List) (s as Map)['provenance']];
      expect(provenances.where((p) => '$p'.startsWith('Visuel « carre.jpg », 1080 × 1080 px')), hasLength(1));
      expect(provenances, contains('Kit de marque de l’espace'));
    });

    testWidgets('zones de texte indiquées : mesure sur l’appareil, erreurs, retrait, vérification, provenances', (
      tester,
    ) async {
      final f = await start(tester);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await choose(tester, 'Type d’audit', 'Visuel');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await reveal(tester, find.text('Visuels publiés'));
      f.fileSource.next = PickedFile('affiche.png', squareImage());
      await tapText(tester, 'Ajouter un visuel');
      await reveal(tester, find.text('Sans zone indiquée, le contraste du texte (VISUAL_007) reste N/D.'));
      expect(find.text('Zones de texte (0 sur 5 au plus)'), findsOneWidget);

      await tapText(tester, 'Indiquer une zone de texte');
      await tapText(tester, 'Mesurer la zone');
      expect(find.text('Indiquez la position et la taille de la zone (ou tracez-la sur l’aperçu).'), findsOneWidget);
      Future<void> zone(String left, String top, String width, String height) async {
        await enter(tester, 'Gauche (%)', left);
        await enter(tester, 'Haut (%)', top);
        await enter(tester, 'Largeur (%)', width);
        await enter(tester, 'Hauteur (%)', height);
        await tapText(tester, 'Mesurer la zone');
        // Décodage dans un isolat : laisser le temps réel s'écouler.
        await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
        await tester.pumpAndSettle();
      }

      await zone('10', '25', '80', '50');
      expect(find.textContaining(RegExp(r'^Contraste [\d,]+:1 — conforme \(4,5:1 au moins\)$')), findsOneWidget);
      await tapText(tester, 'Indiquer une zone de texte');
      await zone('0', '0', '100', '40');
      expect(find.text('Zone uniforme : aucun texte distinct, non mesurable'), findsOneWidget);
      expect(find.text('Zones de texte (2 sur 5 au plus)'), findsOneWidget);
      await tester.tap(find.byTooltip('Retirer la zone 2 de affiche.png'));
      await tester.pumpAndSettle();
      expect(find.text('Zone uniforme : aucun texte distinct, non mesurable'), findsNothing);

      await tapText(tester, 'Vérifier');
      expect(
        find.text('Visuels : 1 analysé sur cet appareil · 1 zone de texte mesurée, dont 0 sous 4,5:1'),
        findsOneWidget,
      );
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      await tapText(tester, 'Enregistrer l’audit');
      final provenances = [for (final s in f.audits.saveCalls.single['sources']! as List) (s as Map)['provenance']];
      expect(
        provenances,
        contains(
          'Zone de texte 1 du visuel « affiche.png » (864 × 540 px à 108, 270), contraste mesuré sur l’appareil',
        ),
      );
    });

    testWidgets('retirer un visuel ; sans couleurs de marque, cohérence N/D', (tester) async {
      final f = await start(tester);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await choose(tester, 'Type d’audit', 'Visuel');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await reveal(tester, find.textContaining('la cohérence avec la marque reste N/D'));
      expect(find.textContaining('la cohérence avec la marque reste N/D'), findsOneWidget);
      f.fileSource.next = PickedFile('carre.jpg', squareImage());
      await tapText(tester, 'Ajouter un visuel');
      expect(find.textContaining(RegExp(r'couleurs de marque : N/D')), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Retirer carre.jpg'));
      await tester.pumpAndSettle();
      expect(find.text('carre.jpg'), findsNothing);
      expect(find.text('0 sur 20 au plus'), findsOneWidget);
      await tapText(tester, 'Vérifier');
      expect(find.text('Visuels : aucun'), findsOneWidget);
    });

    testWidgets('textes d’un PDF : paragraphes choisis, datés et corrigés, puis analysés avec leur provenance', (
      tester,
    ) async {
      final f = await start(tester);
      final doc = pw.Document()
        ..addPage(
          pw.Page(
            build: (_) => pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text('Pagnes tissés à Ouagadougou.', style: pw.TextStyle(font: pw.Font.helvetica(), fontSize: 12)),
                pw.SizedBox(height: 40),
                pw.Text('Nouvelle collection #wax', style: pw.TextStyle(font: pw.Font.helvetica(), fontSize: 12)),
                pw.SizedBox(height: 40),
                pw.Text('Livraison offerte à Ouaga', style: pw.TextStyle(font: pw.Font.helvetica(), fontSize: 12)),
              ],
            ),
          ),
        );
      final pdf = await tester.runAsync(doc.save);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await choose(tester, 'Type d’audit', 'Textes et légendes');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      expect(find.text('Textes d’un PDF ou d’une capture'), findsOneWidget);

      // Fichier qui n'est pas un PDF : message clair, rien n'est ajouté.
      f.fileSource.next = PickedFile('export.csv', Uint8List.fromList('Date;Publication'.codeUnits));
      await tapText(tester, 'Choisir un PDF ou une capture');
      expect(find.text('Ce fichier n’est pas un PDF.'), findsOneWidget);
      expect(f.fileSource.requested.last, ['pdf', 'png', 'jpg', 'jpeg', 'webp']);

      f.fileSource.next = PickedFile('plaquette.pdf', Uint8List.fromList(pdf!));
      await tapText(tester, 'Choisir un PDF ou une capture');
      expect(find.text('plaquette.pdf · 1 page · 3 paragraphes'), findsOneWidget);
      await chooseAny(tester, 'Utilisation du paragraphe 1', 'Bio du profil');
      await chooseAny(tester, 'Utilisation du paragraphe 2', 'Légende d’une publication');
      await enter(tester, 'Date de publication (paragraphe 2, AAAA-MM-JJ)', '2026-12-05');
      expect(find.text('Date hors de la période.'), findsOneWidget);
      await enter(tester, 'Date de publication (paragraphe 2, AAAA-MM-JJ)', '2026-11-05');
      await chooseAny(tester, 'Utilisation du paragraphe 3', 'Légende d’une publication');
      await enter(tester, 'Texte du paragraphe 3', 'Livraison offerte à Ouagadougou');
      await reveal(tester, find.text('Retenus : bio (1 paragraphe) · 2 légendes'));
      expect(find.text('Retenus : bio (1 paragraphe) · 2 légendes'), findsOneWidget);
      await tapText(tester, 'J’ai vérifié les textes retenus');
      await tapText(tester, 'Utiliser les textes retenus');
      final done = find.textContaining('Textes ajoutés à la saisie : la bio du profil et 2 légendes.');
      // Paragraphes retenus repliés : la carte raccourcit et sort de l'écran ; elle garde son état (liste paresseuse).
      final page = find.ancestor(of: find.text('J’ai relevé le profil'), matching: find.byType(Scrollable)).first;
      await tester.scrollUntilVisible(done, -300, scrollable: page);
      expect(done, findsOneWidget);
      expect(find.text('Retenus : aucune bio · 0 légende'), findsOneWidget);
      expect(tester.widget<TextField>(field('Bio ou description')).controller!.text, 'Pagnes tissés à Ouagadougou.');
      await reveal(tester, find.text('Livraison offerte à Ouagadougou'));
      expect(find.text('Livraison offerte à Ouagadougou'), findsOneWidget);

      await tapText(tester, 'Vérifier');
      expect(find.text('Profil : relevé (bio tirée d’un PDF)'), findsOneWidget);
      expect(
        find.text('Publications : 2 (échantillon) · 1 sans date, non analysée : ajoutez la date de publication'),
        findsOneWidget,
      );
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      await tapText(tester, 'Enregistrer l’audit');
      final provenances = [
        for (final s in f.audits.saveCalls.single['sources']! as List) '${(s as Map)['provenance']}',
      ];
      expect(
        provenances.where(
          (p) => RegExp(
            r'^Profil réseau non précisé relevé le .* \(saisie ; bio tirée du PDF « plaquette\.pdf », empreinte SHA-256 [0-9a-f]{12}\)$',
          ).hasMatch(p),
        ),
        hasLength(1),
      );
      expect(
        provenances.where(
          (p) => RegExp(
            r'^2 publication\(s\) réseau non précisé, échantillon de la période '
            r'\(légendes tirées du PDF « plaquette\.pdf », empreinte SHA-256 [0-9a-f]{12}\)$',
          ).hasMatch(p),
        ),
        hasLength(1),
      );
    });

    testWidgets(
      'capture lue par reconnaissance de texte : confiance, erreurs, textes vérifiés et provenance (ADR-0044)',
      (tester) async {
        final f = await start(tester);
        await tapText(tester, 'Maison Lysa');
        await tapText(tester, 'Nouvel audit');
        await tester.pumpAndSettle();
        await choose(tester, 'Type d’audit', 'Textes et légendes');
        await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
        await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
        await tapText(tester, 'Continuer');
        PickedFile capture(String name) => PickedFile(name, Uint8List.fromList([137, 80, 78, 71]));

        f.ocr.next = const OcrError(OcrErrorKind.unavailable);
        f.fileSource.next = capture('profil.png');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(find.text(OcrErrorKind.unavailable.message), findsOneWidget);
        f.ocr.next = const <OcrBlock>[];
        f.fileSource.next = capture('vide.jpg');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(find.text('Aucun texte n’a été reconnu dans cette image.'), findsOneWidget);

        f.ocr.next = const [
          OcrBlock(text: 'Pagnes tissés à Ouagadougou.', page: 1, confidence: 94, x0: 0, y0: 0, x1: 10, y1: 10),
          OcrBlock(text: 'Livraison offerte le samedl.', page: 1, confidence: 58, x0: 0, y0: 20, x1: 10, y1: 30),
        ];
        f.fileSource.next = capture('profil.png');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(
          find.textContaining(
            RegExp(r'^profil\.png · capture lue par reconnaissance de texte, confiance moyenne \d+ % · 2 paragraphes$'),
          ),
          findsOneWidget,
        );
        expect(f.ocr.calls.last, (bytes: 4, page: 1));
        expect(find.text('Texte reconnu automatiquement'), findsOneWidget);
        await reveal(tester, find.text('Paragraphe 1 · confiance de lecture 94 %'));
        expect(find.text('À vérifier attentivement'), findsOneWidget);
        await chooseAny(tester, 'Utilisation du paragraphe 1', 'Bio du profil');
        await chooseAny(tester, 'Utilisation du paragraphe 2', 'Légende d’une publication');
        await enter(tester, 'Texte du paragraphe 2', 'Livraison offerte le samedi.');
        await enter(tester, 'Date de publication (paragraphe 2, AAAA-MM-JJ)', '2026-11-07');
        await tapText(tester, 'J’ai vérifié les textes retenus');
        await tapText(tester, 'Utiliser les textes retenus');
        expect(tester.widget<TextField>(field('Bio ou description')).controller!.text, 'Pagnes tissés à Ouagadougou.');

        await tapText(tester, 'Vérifier');
        expect(find.text('Profil : relevé (bio tirée d’une capture, lue par reconnaissance de texte)'), findsOneWidget);
        await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
        await tapText(tester, 'Analyser');
        await tapText(tester, 'Enregistrer l’audit');
        final provenances = [
          for (final s in f.audits.saveCalls.single['sources']! as List) '${(s as Map)['provenance']}',
        ];
        expect(
          provenances.where(
            (p) => RegExp(
              r'bio tirée de la capture « profil\.png » lue sur l’appareil par reconnaissance de texte '
              r'\(OCR, confiance moyenne \d+ %\), empreinte SHA-256 [0-9a-f]{12}\)$',
            ).hasMatch(p),
          ),
          hasLength(1),
        );
        expect(provenances.where((p) => p.contains('légendes tirées de la capture « profil.png »')), hasLength(1));
      },
    );

    testWidgets(
      'PDF scanné : pages lues par reconnaissance de texte, rotation transmise, pages non lues et limite (ADR-0047)',
      (tester) async {
        final f = await start(tester);
        await tapText(tester, 'Maison Lysa');
        await tapText(tester, 'Nouvel audit');
        await tester.pumpAndSettle();
        await choose(tester, 'Type d’audit', 'Textes et légendes');
        await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
        await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
        await tapText(tester, 'Continuer');
        PickedFile scan(String fixture, String name) =>
            PickedFile(name, File('../../tests/fixtures/imports/pdf-images/$fixture').readAsBytesSync());

        // Images non prises en charge (CCITT, JPEG 2000) : message qui oriente vers les captures.
        f.fileSource.next = scan('unsupported.pdf', 'fax.pdf');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(find.text(PdfErrorKind.noImage.message), findsOneWidget);
        expect(f.ocr.calls, isEmpty);

        // Douze pages : les dix premières sont lues (PNG en niveaux de gris), la limite est signalée.
        f.ocr.next = (int page) => [
          OcrBlock(text: 'Texte de la page $page', page: page, confidence: 90, x0: 0, y0: 0, x1: 1, y1: 1),
        ];
        f.fileSource.next = scan('many.pdf', 'catalogue.pdf');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(
          find.text(
            'catalogue.pdf · PDF scanné de 12 pages, lu par reconnaissance de texte, confiance moyenne 90 % · '
            '10 paragraphes',
          ),
          findsOneWidget,
        );
        expect(find.textContaining('Seules les 10 premières pages sont lues (2 pages non lues)'), findsOneWidget);
        expect([for (final c in f.ocr.calls) c.page], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        expect(f.ocr.kinds.toSet(), {'png'});

        // JPEG transmis avec leur rotation ; page 2 illisible : les autres restent proposées, la page est signalée.
        f.ocr.calls.clear();
        f.ocr.rotations.clear();
        f.ocr.kinds.clear();
        f.ocr.next = (int page) => page == 2
            ? const OcrError(OcrErrorKind.unreadable)
            : [
                OcrBlock(text: 'Pagnes tissés à Ouagadougou.', page: page, confidence: 92, x0: 0, y0: 0, x1: 1, y1: 1),
                OcrBlock(text: 'Nouvelle colection #wax', page: page, confidence: 61, x0: 0, y0: 2, x1: 1, y1: 3),
              ];
        f.fileSource.next = scan('jpeg-rotation.pdf', 'plaquette-scannee.pdf');
        await tapText(tester, 'Choisir un PDF ou une capture');
        expect(
          find.textContaining(
            RegExp(
              r'^plaquette-scannee\.pdf · PDF scanné de 3 pages, lu par reconnaissance de texte, '
              r'confiance moyenne \d+ % · 4 paragraphes$',
            ),
          ),
          findsOneWidget,
        );
        expect([for (final c in f.ocr.calls) c.page], [1, 2, 3]);
        expect(f.ocr.rotations, [90, 0, 90]);
        expect(f.ocr.kinds.toSet(), {'jpeg'});
        expect(find.textContaining(RegExp(r'^Page 2 : pas d’image lisible')), findsOneWidget);
        expect(find.textContaining('Comparez chaque paragraphe retenu avec le document'), findsOneWidget);
        await reveal(tester, find.text('Paragraphe 1 · page 1 · confiance de lecture 92 %'));
        expect(find.text('À vérifier attentivement'), findsWidgets);
        await chooseAny(tester, 'Utilisation du paragraphe 1', 'Bio du profil');
        await chooseAny(tester, 'Utilisation du paragraphe 2', 'Légende d’une publication');
        await enter(tester, 'Texte du paragraphe 2', 'Nouvelle collection #wax');
        await enter(tester, 'Date de publication (paragraphe 2, AAAA-MM-JJ)', '2026-11-09');
        await tapText(tester, 'J’ai vérifié les textes retenus');
        await tapText(tester, 'Utiliser les textes retenus');
        expect(tester.widget<TextField>(field('Bio ou description')).controller!.text, 'Pagnes tissés à Ouagadougou.');

        await tapText(tester, 'Vérifier');
        expect(
          find.text('Profil : relevé (bio tirée d’un PDF scanné, lu par reconnaissance de texte)'),
          findsOneWidget,
        );
        await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
        await tapText(tester, 'Analyser');
        await tapText(tester, 'Enregistrer l’audit');
        final provenances = [
          for (final s in f.audits.saveCalls.single['sources']! as List) '${(s as Map)['provenance']}',
        ];
        expect(
          provenances.where(
            (p) => RegExp(
              r'bio tirée du PDF scanné « plaquette-scannee\.pdf » lu sur l’appareil par reconnaissance de texte '
              r'\(OCR, confiance moyenne \d+ %\), empreinte SHA-256 [0-9a-f]{12}\)$',
            ).hasMatch(p),
          ),
          hasLength(1),
        );
        expect(
          provenances.where((p) => p.contains('légendes tirées du PDF scanné « plaquette-scannee.pdf »')),
          hasLength(1),
        );
      },
    );

    testWidgets(
      'audit automatique : recherche d’un profil YouTube, choix, données lues vérifiées puis enregistrées (ADR-0048)',
      (tester) async {
        final semantics = tester.ensureSemantics();
        final f = await start(tester);
        await tapText(tester, 'Maison Lysa');
        await tapText(tester, 'Nouvel audit');
        await tester.pumpAndSettle();
        expect(find.text('Audit automatique : trouver le profil'), findsOneWidget);
        await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
        await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');

        // Réseau sans recherche officielle : la saisie reste proposée.
        await chooseAny(tester, 'Réseau', 'Instagram');
        expect(find.textContaining('disponible pour YouTube et Facebook. Pour Instagram, continuez'), findsOneWidget);
        await chooseAny(tester, 'Réseau', 'YouTube');
        const query = 'Nom du profil YouTube, @nom ou adresse';

        await enter(tester, query, 'a');
        await tapText(tester, 'Rechercher');
        expect(find.text(SocialSearchErrorKind.invalid.message), findsOneWidget);
        expect(f.socialSearch.calls, isEmpty);

        f.socialSearch.results = const SocialSearchError(SocialSearchErrorKind.quota);
        await enter(tester, query, 'Lysa');
        await tapText(tester, 'Rechercher');
        expect(find.text(SocialSearchErrorKind.quota.message), findsOneWidget);

        const lysa = SocialChannel(
          id: 'UCaaaaaaaaaaaaaaaaaaaaaa',
          name: 'Maison Lysa',
          handle: '@maisonlysa',
          description: 'Pagnes sur mesure.',
          subscribers: 1500,
          videos: 12,
        );
        f.socialSearch.results = const [
          lysa,
          SocialChannel(
            id: 'UCbbbbbbbbbbbbbbbbbbbbbb',
            name: 'Lysa Couture',
            handle: null,
            description: '',
            subscribers: null,
            videos: 3,
          ),
        ];
        await tapText(tester, 'Rechercher');
        expect(find.text('2 profils trouvés'), findsOneWidget);
        expect(find.text('@maisonlysa · 1\u202f500 abonnés · 12 vidéos'), findsOneWidget);
        expect(find.text('abonnés masqués · 3 vidéos'), findsOneWidget);

        f.socialSearch.reads[lysa.id] = const SocialRead(
          profile: lysa,
          url: 'https://www.youtube.com/@maisonlysa',
          bannerPresent: true,
          videos: [
            SocialVideo(
              id: 'vid00000001',
              publishedAt: '2026-11-20T09:00:00.000Z',
              title: 'Nouvelle collection',
              description: 'Commandez sur WhatsApp #wax',
              likes: 25,
              comments: 4,
              views: 300,
            ),
            SocialVideo(
              id: 'vid00000002',
              publishedAt: '2026-11-05T18:00:00.000Z',
              title: 'Atelier',
              description: '',
              likes: null,
              comments: 1,
              views: 120,
            ),
          ],
          complete: true,
          fetchedAt: '2026-11-30T10:00:00.000Z',
        );
        final audit = find.bySemanticsLabel('Auditer ce profil : Maison Lysa');
        await tester.ensureVisible(audit);
        await tester.pumpAndSettle();
        await tester.tap(audit);
        await tester.pumpAndSettle();
        expect(f.socialSearch.calls.last, 'read YouTube ${lysa.id} 2026-11-01 2026-11-30');
        expect(find.text('Étape 3 sur 4'), findsOneWidget);
        expect(find.text('Données lues sur YouTube : « Maison Lysa »'), findsOneWidget);
        expect(find.textContaining('Profil, abonnés et 2 vidéos de la période (liste complète)'), findsOneWidget);
        expect(find.text('Profil : relevé (lu par l’API officielle du réseau)'), findsOneWidget);
        expect(find.text('Publications : 2 (liste complète)'), findsOneWidget);

        // « Retour » ramène à la recherche, résultats et saisie gardés (ADR-0049).
        await tapText(tester, 'Retour');
        expect(find.text('Étape 1 sur 4'), findsOneWidget);
        expect(find.text('2 profils trouvés'), findsOneWidget);
        expect(tester.widget<TextField>(field(query)).controller!.text, 'Lysa');
        await tester.ensureVisible(audit);
        await tester.pumpAndSettle();
        await tester.tap(audit);
        await tester.pumpAndSettle();
        expect(find.text('Étape 3 sur 4'), findsOneWidget);
        // « Compléter la saisie » : les données lues y sont, l'origine « API » est affichée.
        await tapText(tester, 'Compléter la saisie');
        expect(find.text('Étape 2 sur 4'), findsOneWidget);
        expect(find.text('Lu par l’API officielle du réseau'), findsOneWidget);
        await reveal(tester, field('Nom affiché du profil'));
        expect(tester.widget<TextField>(field('Nom affiché du profil')).controller!.text, 'Maison Lysa');
        await tapText(tester, 'Vérifier');
        await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
        await tapText(tester, 'Analyser');
        expect(find.text('Étape 4 sur 4'), findsOneWidget);
        await tapText(tester, 'Enregistrer l’audit');
        final saved = f.audits.saveCalls.single;
        expect([for (final s in saved['sources']! as List) (s as Map)['kind']], ['api', 'api', 'api']);
        expect({for (final e in saved['evidence']! as List) (e as Map)['evidence_source']}, {'api'});
        final provenances = [for (final s in saved['sources']! as List) '${(s as Map)['provenance']}'];
        expect(
          provenances.where(
            (p) => RegExp(
              r'^Profil YouTube relevé le .* \(API officielle ; profil lu par l’API officielle YouTube le 2026-11-30 '
              r'\(chaîne « Maison Lysa », @maisonlysa\)\)$',
            ).hasMatch(p),
          ),
          hasLength(1),
        );
        expect(
          provenances.where((p) => p.startsWith('2 publication(s) YouTube, liste complète de la période (vidéos lues')),
          hasLength(1),
        );
        semantics.dispose();
      },
    );

    testWidgets(
      'audit automatique Facebook : connexion dans le navigateur, Pages gérées relues, lecture vérifiée (ADR-0056)',
      (tester) async {
        final semantics = tester.ensureSemantics();
        final f = await start(tester);
        await tapText(tester, 'Maison Lysa');
        await tapText(tester, 'Nouvel audit');
        await tester.pumpAndSettle();
        await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
        await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
        // Réseau non précisé : choix du réseau à lire.
        expect(find.text('Réseau à lire'), findsOneWidget);
        await tapText(tester, 'Facebook');
        expect(find.text('Connecter la Page (recommandé)'), findsOneWidget);

        const page = FacebookPage(
          id: '102938475610293',
          name: 'Page Lysa',
          username: 'maisonlysa',
          category: 'Boutique',
          about: 'Pagnes sur mesure.',
          followers: 2450,
        );
        final fb = f.socialSearch.facebook
          ..pendingPolls = 1
          ..managed = const [page];
        fb.reads[page.id] = const FacebookRead(
          page: page,
          url: 'https://www.facebook.com/maisonlysa',
          website: null,
          coverPresent: true,
          picturePresent: true,
          posts: [
            FacebookPost(
              id: '102938475610293_100001',
              publishedAt: '2026-11-20T09:30:00.000Z',
              message: 'Nouvelle collection',
              format: FacebookFormat.photo,
              reactions: 41,
              comments: 5,
              shares: 2,
              viewers: 812,
            ),
          ],
          complete: true,
          insights: true,
          fetchedAt: '2026-11-30T10:00:00.000Z',
        );
        await tapText(tester, 'Se connecter avec Facebook');
        expect(f.opened, ['https://www.facebook.com/v27.0/dialog/oauth?client_id=1']);
        expect(fb.originSent, isFalse);
        expect(find.textContaining('Terminez la connexion dans Facebook'), findsOneWidget);
        // Première interrogation : connexion en attente ; la seconde trouve la Page.
        await tester.pump(const Duration(seconds: 3));
        await tester.pump(const Duration(seconds: 3));
        await tester.pumpAndSettle();
        expect(find.text('1 Page gérée'), findsOneWidget);
        expect(find.text('@maisonlysa · Boutique · 2\u202f450 abonnés'), findsOneWidget);
        final audit = find.bySemanticsLabel('Auditer cette Page : Page Lysa');
        await tester.ensureVisible(audit);
        await tester.pumpAndSettle();
        await tester.tap(audit);
        await tester.pumpAndSettle();
        expect(f.socialSearch.calls, [
          'facebook connect -',
          'facebook pages cccc',
          'facebook pages cccc',
          'facebook read 102938475610293 2026-11-01 2026-11-30 connectée',
        ]);
        expect(find.text('Étape 3 sur 4'), findsOneWidget);
        expect(find.text('Données lues sur Facebook : « Page Lysa »'), findsOneWidget);
        expect(
          find.textContaining(
            'Profil, abonnés et 1 publication de la période (liste complète), avec les vues uniques mesurées par Meta',
          ),
          findsOneWidget,
        );
        expect(find.text('Publications : 1 (liste complète)'), findsOneWidget);
        semantics.dispose();
      },
    );

    testWidgets('audit automatique Facebook : Page lue par son adresse ; refus de Meta expliqué (ADR-0056)', (
      tester,
    ) async {
      final f = await start(tester);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await chooseAny(tester, 'Réseau', 'Facebook');
      expect(find.text('Réseau à lire'), findsNothing);
      const address = 'Adresse de la Page Facebook, @nom ou identifiant';
      await enter(tester, address, 'a');
      await tapText(tester, 'Lire la Page');
      expect(find.text(SocialSearchErrorKind.invalid.messageFor(Platform.facebook)), findsOneWidget);
      f.socialSearch.facebook.found = const SocialSearchError(SocialSearchErrorKind.forbidden);
      await enter(tester, address, 'https://www.facebook.com/autrepage');
      await tapText(tester, 'Lire la Page');
      expect(find.text(SocialSearchErrorKind.forbidden.message), findsOneWidget);
      expect(f.socialSearch.calls, ['facebook search https://www.facebook.com/autrepage']);
    });

    testWidgets('objectifs chiffrés : saisis, contrôlés, repris dans la vérification et l’enregistrement', (
      tester,
    ) async {
      final f = await start(tester);
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await choose(tester, 'Type d’audit', 'Performances');
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      await reveal(tester, find.text('Objectifs chiffrés'));
      await enter(tester, 'Publications par semaine visées', '0');
      await enter(tester, 'Taux d’engagement visé sur la portée (%)', '4');
      await tapText(tester, 'Vérifier');
      expect(find.text('Objectifs : 2 renseigné(s)'), findsOneWidget);
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.textContaining('Objectif supérieur à 0 attendu.'), findsWidgets);
      await tapText(tester, 'Retour');
      await enter(tester, 'Publications par semaine visées', '3');
      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      await tapText(tester, 'Enregistrer l’audit');
      final provenances = [
        for (final x in f.audits.saveCalls.single['sources']! as List) '${(x as Map)['provenance']}',
      ];
      expect(provenances, contains('Objectifs chiffrés déclarés à la saisie'));
    });

    testWidgets('statistiques du compte importées d’un export quotidien : valeurs établies, provenance', (
      tester,
    ) async {
      final f = await start(tester);
      final lines = ['Date;Abonnés;Interactions'];
      for (var day = 1; day <= 30; day++) {
        lines.add('${day.toString().padLeft(2, '0')}/11/2026;${1000 + day * 5};10');
      }
      await tapText(tester, 'Maison Lysa');
      await tapText(tester, 'Nouvel audit');
      await tester.pumpAndSettle();
      await enter(tester, 'Début de la période (AAAA-MM-JJ)', '2026-11-01');
      await enter(tester, 'Fin de la période (AAAA-MM-JJ)', '2026-11-30');
      await tapText(tester, 'Continuer');
      f.fileSource.next = PickedFile('stats.csv', Uint8List.fromList(utf8.encode(lines.join('\n'))));
      await tapText(tester, 'Choisir un export quotidien');
      expect(find.text('30 jours de la période sur 30 dans le fichier'), findsOneWidget);
      expect(find.textContaining('(total du 01/11/2026, premier jour)'), findsOneWidget);
      expect(find.textContaining('(somme des 30 jours de la période)'), findsOneWidget);
      await tapText(tester, 'J’ai vérifié les valeurs extraites');
      await tapText(tester, 'Utiliser ces valeurs');
      expect(find.text('Statistiques utilisées'), findsOneWidget);
      await reveal(tester, field('Interactions totales'));
      expect(tester.widget<TextField>(field('Abonnés au début')).controller!.text, '1005');
      expect(tester.widget<TextField>(field('Abonnés à la fin')).controller!.text, '1150');
      expect(tester.widget<TextField>(field('Interactions totales')).controller!.text, '300');
      await tapText(tester, 'Vérifier');
      await tapText(tester, 'Ces données proviennent de sources que j’ai le droit d’utiliser');
      await tapText(tester, 'Analyser');
      expect(find.text('Étape 4 sur 4'), findsOneWidget);
      await tapText(tester, 'Enregistrer l’audit');
      final provenances = [
        for (final x in f.audits.saveCalls.single['sources']! as List) '${(x as Map)['provenance']}',
      ];
      expect(
        provenances.where(
          (p) => RegExp(
            r'^Statistiques du compte .* \(export\) \(export « stats\.csv », empreinte SHA-256 [0-9a-f]{12}\)$',
          ).hasMatch(p),
        ),
        hasLength(1),
      );
    });

    testWidgets('espace archivé : pas de nouvel audit', (tester) async {
      await start(tester, archived: true);
      await tapText(tester, 'Maison Lysa');
      expect(find.text('Nouvel audit'), findsNothing);
    });
  });
}
