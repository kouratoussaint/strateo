import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/geo.dart';
import 'package:strateo_app/data/ids.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/workspaces.dart';

import 'support/fakes.dart';

Future<void> start(WidgetTester tester, Fakes f) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
}

(Fakes, FakeAccount) newUser() {
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.auth.restore(account);
  return (f, account);
}

Finder field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
);

Future<void> tapText(WidgetTester tester, String text) async {
  if (find.text(text).evaluate().isEmpty) {
    await tester.scrollUntilVisible(find.text(text), 200, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(find.text(text).last);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).last);
  await tester.pumpAndSettle();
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

void main() {
  group('premier accueil', () {
    testWidgets('un nouveau compte choisit d’abord son mode', (tester) async {
      final (f, _) = newUser();
      await start(tester, f);
      expect(find.text('Bienvenue Awa'), findsOneWidget);
      expect(find.text('Étape 1 sur 2'), findsOneWidget);
      for (final label in accountModeLabels.values) {
        expect(find.text(label), findsOneWidget);
      }
      expect(find.byType(NavigationBar), findsNothing);
      final handle = tester.ensureSemantics();
      await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
      await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
      handle.dispose();
    });

    testWidgets('entreprise : crée l’espace puis ouvre l’accueil', (tester) async {
      final (f, account) = newUser();
      await start(tester, f);
      await tapText(tester, 'Entreprise');
      await tapText(tester, 'Continuer');
      expect(find.text('Votre espace'), findsOneWidget);
      expect(find.text('Étape 2 sur 2'), findsOneWidget);
      await tester.enterText(field('Nom de l’activité'), '  Boutique Awa  ');
      await choose(tester, 'Secteur d’activité', 'Mode et habillement');
      await choose(tester, 'Pays', 'Sénégal');
      await tester.enterText(field('Ville'), 'Dakar');
      await tapText(tester, 'Créer mon espace');
      expect(find.text('Bonjour Awa'), findsOneWidget);
      expect(f.workspaces.setupCalls, hasLength(1));
      final call = f.workspaces.setupCalls.single;
      expect(call.name, 'Boutique Awa');
      expect(call.type, WorkspaceType.business);
      expect(call.sectorId, 'mode');
      expect(call.country, 'SN');
      expect(call.city, 'Dakar');
      expect(call.timezone, 'Africa/Dakar');
      expect(call.id, matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
      expect(f.profiles.rows[account.id]?.accountMode, AccountMode.business);
      await tester.scrollUntilVisible(find.text('Boutique Awa'), 300);
      await tester.pumpAndSettle();
      expect(find.text('Mon espace'), findsWidgets);
      expect(find.text('Boutique Awa'), findsOneWidget);
      expect(find.text('Mode et habillement'), findsOneWidget);
      expect(find.text('Dakar, Sénégal'), findsOneWidget);
    });

    testWidgets('Social Media Manager : premier client ou prospect', (tester) async {
      final (f, _) = newUser();
      await start(tester, f);
      await tapText(tester, 'Social Media Manager');
      await tapText(tester, 'Continuer');
      expect(find.text('Votre premier client'), findsOneWidget);
      await tester.enterText(field('Nom du client'), 'Maquis Le Baobab');
      await tapText(tester, 'Prospect');
      await tapText(tester, 'Ajouter le client');
      expect(f.workspaces.setupCalls.single.type, WorkspaceType.prospect);
      expect(f.workspaces.setupCalls.single.timezone, 'Africa/Ouagadougou');
      await tester.scrollUntilVisible(find.text('Prospect'), 300);
      await tester.pumpAndSettle();
      expect(find.text('Mes clients'), findsOneWidget);
      expect(find.text('Prospect'), findsOneWidget);
    });

    testWidgets('valide le nom avant tout appel et permet de revenir', (tester) async {
      final (f, _) = newUser();
      await start(tester, f);
      await tapText(tester, 'Créateur de contenu');
      await tapText(tester, 'Continuer');
      await tapText(tester, 'Créer mon espace');
      expect(find.text('Indiquez le nom de votre activité.'), findsOneWidget);
      expect(f.workspaces.setupCalls, isEmpty);
      await tapText(tester, 'Retour');
      expect(find.text('Étape 1 sur 2'), findsOneWidget);
    });

    testWidgets('après un échec, la nouvelle tentative réutilise le même identifiant', (tester) async {
      final (f, _) = newUser();
      await start(tester, f);
      await tapText(tester, 'Entreprise');
      await tapText(tester, 'Continuer');
      await tester.enterText(field('Nom de l’activité'), 'Boutique Awa');
      f.workspaces.failNext = DataErrorKind.network;
      await tapText(tester, 'Créer mon espace');
      expect(find.textContaining('réessayer sans risque de doublon'), findsOneWidget);
      await tapText(tester, 'Créer mon espace');
      expect(find.text('Bonjour Awa'), findsOneWidget);
      expect(f.workspaces.setupCalls, hasLength(2));
      expect(f.workspaces.setupCalls[0].id, f.workspaces.setupCalls[1].id);
      expect(f.workspaces.rows, hasLength(1));
    });

    testWidgets('secteurs indisponibles : erreur et reprise', (tester) async {
      final (f, _) = newUser();
      f.workspaces.sectorFailures = 1;
      await start(tester, f);
      await tapText(tester, 'Entreprise');
      await tapText(tester, 'Continuer');
      expect(find.text('Secteurs indisponibles'), findsOneWidget);
      await tapText(tester, 'Réessayer');
      expect(find.text('Secteur d’activité'), findsOneWidget);
    });

    testWidgets('compte configuré : application directe, mode visible dans le profil', (tester) async {
      final f = Fakes();
      final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
      f.onboard(account, mode: AccountMode.smm);
      f.auth.restore(account);
      await start(tester, f);
      expect(find.text('Bonjour Awa'), findsOneWidget);
      await tapText(tester, 'Profil');
      expect(find.text('Social Media Manager'), findsOneWidget);
    });

    testWidgets('déconnexion possible pendant l’accueil', (tester) async {
      final (f, _) = newUser();
      await start(tester, f);
      await tapText(tester, 'Se déconnecter');
      expect(find.text('Connexion'), findsOneWidget);
      expect(f.auth.currentUser, isNull);
    });
  });

  group('données des espaces', () {
    test('identifiant UUID v4 aléatoire', () {
      final ids = {for (var i = 0; i < 200; i++) uuidV4()};
      expect(ids, hasLength(200));
      for (final id in ids) {
        expect(id, matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')));
      }
    });

    test('lecture d’une ligne avec profil d’activité objet ou tableau', () {
      final a = WorkspaceSummary.fromRow({
        'id': 'w1',
        'name': 'A',
        'type': 'business',
        'status': 'active',
        'business_profiles': {'sector_id': 'mode', 'country': 'BF', 'city': 'Ouaga'},
      });
      expect((a.sectorId, a.country, a.city, a.archived), ('mode', 'BF', 'Ouaga', false));
      final b = WorkspaceSummary.fromRow({
        'id': 'w2',
        'name': 'B',
        'type': 'prospect',
        'status': 'archived',
        'business_profiles': <Object?>[],
      });
      expect((b.type, b.archived, b.sectorId), (WorkspaceType.prospect, true, null));
    });

    test('contrôles identiques à la fonction SQL', () {
      SetupWorkspaceInput input({String name = 'Boutique', String country = 'BF', String? city}) => SetupWorkspaceInput(
        id: uuidV4(),
        name: name,
        type: WorkspaceType.business,
        sectorId: 'general',
        country: country,
        city: city,
        timezone: 'Africa/Ouagadougou',
      );
      expect(validateSetup(input()), isNull);
      expect(validateSetup(input(name: ' '))?.kind, DataErrorKind.invalid);
      expect(validateSetup(input(name: 'x' * 121))?.kind, DataErrorKind.invalid);
      expect(validateSetup(input(country: 'bf'))?.kind, DataErrorKind.invalid);
      expect(validateSetup(input(city: 'x' * 121))?.kind, DataErrorKind.invalid);
    });

    test('pays uniques et fuseaux de la liste', () {
      expect({for (final c in countries) c.code}, hasLength(countries.length));
      expect(timezones, contains('Africa/Ouagadougou'));
      expect(countryByCode('SN')?.timezone, 'Africa/Dakar');
    });
  });
}
