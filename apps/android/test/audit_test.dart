import 'dart:convert';
import 'dart:io';

import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/audit/describe.dart';
import 'package:strateo_app/audit/draft.dart';
import 'package:strateo_app/audit/numbers.dart';
import 'package:strateo_app/audit/payload.dart';
import 'package:strateo_app/audit/time.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/imports/file_source.dart';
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

    test(
      'kit vide ou absent : aucun contexte de marque ; visuels ignorés hors périmètre ; visuels seuls suffisent',
      () {
        final empty = toAuditData(
          draft(),
          ctx('Africa/Ouagadougou', const BrandContext(name: 'Maison Lysa', colors: [], fonts: [])),
        );
        expect(empty.data.brand, isNull);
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
      await reveal(tester, find.text('Critères analysés'));
      expect(find.text('Critères analysés'), findsOneWidget);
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
      expect(provenances, contains('Kit de marque de l’espace (couleurs et polices renseignées)'));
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

    testWidgets('espace archivé : pas de nouvel audit', (tester) async {
      await start(tester, archived: true);
      await tapText(tester, 'Maison Lysa');
      expect(find.text('Nouvel audit'), findsNothing);
    });
  });
}
