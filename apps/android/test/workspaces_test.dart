import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/workspace_detail.dart';
import 'package:strateo_app/data/workspaces.dart';

import 'support/fakes.dart';

Future<void> start(WidgetTester tester, Fakes f) async {
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(StrateoApp(services: f.services));
  await tester.pumpAndSettle();
}

(Fakes, FakeWorkspaceRow) setup({AccountMode mode = AccountMode.smm, WorkspaceType? type}) {
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa');
  f.onboard(account, mode: mode, name: 'Maison Lysa', type: type);
  f.auth.restore(account);
  return (f, f.workspaces.rows.single);
}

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

void main() {
  testWidgets('navigation : entrée Clients pour un Social Media Manager seulement', (tester) async {
    final (smm, _) = setup();
    await start(tester, smm);
    List<String> labels() =>
        tester.widgetList<NavigationDestination>(find.byType(NavigationDestination)).map((d) => d.label).toList();
    expect(labels(), ['Accueil', 'Clients', 'Audits', 'Conseils', 'Profil']);
  });

  testWidgets('portefeuille : filtre et ajout sans doublon', (tester) async {
    final (f, ws) = setup();
    f.workspaces.rows.add(
      FakeWorkspaceRow(
        ws.ownerId,
        const WorkspaceSummary(id: 'ws-old', name: 'Ancien client', type: WorkspaceType.client, archived: true),
      ),
    );
    await start(tester, f);
    await tapText(tester, 'Clients');
    expect(find.text('Maison Lysa'), findsOneWidget);
    expect(find.text('Ancien client'), findsNothing);
    await tapText(tester, 'Archivés');
    expect(find.text('Ancien client'), findsOneWidget);
    await tapText(tester, 'Actifs');

    await tapText(tester, 'Ajouter un client');
    await tapText(tester, 'Ajouter le client');
    expect(find.text('Indiquez le nom du client.'), findsOneWidget);
    await enter(tester, 'Nom du client', 'Maquis Le Baobab');
    f.workspaces.failNext = DataErrorKind.network;
    await tapText(tester, 'Ajouter le client');
    expect(find.textContaining('réessayer sans risque de doublon'), findsOneWidget);
    await tapText(tester, 'Ajouter le client');
    expect(find.text('Nouveau client'), findsNothing);
    expect(find.text('Maquis Le Baobab'), findsOneWidget);
    expect(f.workspaces.setupCalls, hasLength(2));
    expect(f.workspaces.setupCalls[0].id, f.workspaces.setupCalls[1].id);
  });

  testWidgets('fiche : renommage, profil d’activité contrôlé, objectifs', (tester) async {
    final (f, ws) = setup(mode: AccountMode.business);
    await start(tester, f);
    await tapText(tester, 'Maison Lysa');
    expect(find.text('Identité'), findsOneWidget);
    await enter(tester, 'Nom', 'Maison Lysa SARL');
    await tapText(tester, 'Enregistrer le nom');
    expect(ws.summary.name, 'Maison Lysa SARL');

    await enter(tester, 'E-mail professionnel', 'pas-un-email');
    await enter(tester, 'Site Web', 'lysa.bf');
    await tapText(tester, 'Enregistrer le profil');
    expect(find.text('Adresse e-mail invalide.'), findsOneWidget);
    expect(find.text('L’adresse doit commencer par https://.'), findsOneWidget);
    await enter(tester, 'E-mail professionnel', 'contact@lysa.bf');
    await enter(tester, 'Site Web', 'https://lysa.bf');
    await tapText(tester, 'Enregistrer le profil');
    expect(find.text('Profil d’activité enregistré'), findsOneWidget);
    expect(ws.details?.contactEmail, 'contact@lysa.bf');

    await enter(tester, 'Objectif', 'Recevoir plus de commandes sur WhatsApp');
    await enter(tester, 'Cible', '-3');
    await tapText(tester, 'Ajouter l’objectif');
    expect(find.text('Indiquez un nombre positif, ou laissez vide.'), findsOneWidget);
    await enter(tester, 'Cible', '1 500,5');
    await tapText(tester, 'Ajouter l’objectif');
    expect(find.text('Recevoir plus de commandes sur WhatsApp'), findsOneWidget);
    expect(find.textContaining('Cible : 1 500,5'), findsOneWidget);
    await enter(tester, 'Objectif', 'Être reconnu à Bobo-Dioulasso');
    await tapText(tester, 'Ajouter l’objectif');
    expect(find.textContaining('Cible non chiffrée'), findsOneWidget);
    expect(ws.objectives.map((o) => o.target), [1500.5, null]);
  });

  testWidgets('fiche : profils sociaux contrôlés, nom déduit, doublon', (tester) async {
    final (f, ws) = setup(mode: AccountMode.business);
    await start(tester, f);
    await tapText(tester, 'Maison Lysa');
    await enter(tester, 'Adresse du profil', 'https://instagram.com/lysa');
    await tapText(tester, 'Ajouter le profil');
    expect(find.text('Cette adresse n’appartient pas au réseau choisi.'), findsOneWidget);
    final dropdown = find.byWidgetPredicate((w) => w is DropdownButtonFormField<Platform>);
    await reveal(tester, dropdown);
    await tester.tap(dropdown);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Instagram').last);
    await tester.pumpAndSettle();
    await enter(tester, 'Adresse du profil', 'https://www.instagram.com/maison.lysa/?igsh=xyz');
    await tapText(tester, 'Ajouter le profil');
    expect(ws.socials.single.profileUrl, 'https://www.instagram.com/maison.lysa');
    expect(ws.socials.single.handle, '@maison.lysa');
    expect(find.text('Instagram · @maison.lysa'), findsOneWidget);
    await enter(tester, 'Adresse du profil', 'https://www.instagram.com/maison.lysa');
    await tapText(tester, 'Ajouter le profil');
    expect(find.text('Cet élément existe déjà.'), findsOneWidget);
  });

  testWidgets('prospect : conversion, archivage en lecture seule, réactivation', (tester) async {
    final (f, ws) = setup(type: WorkspaceType.prospect);
    await start(tester, f);
    await tapText(tester, 'Maison Lysa');
    await tapText(tester, 'Convertir en client');
    expect(find.text('Prospect converti en client'), findsOneWidget);
    expect(ws.summary.type, WorkspaceType.client);
    await tapText(tester, 'Archiver');
    expect(find.text('Espace archivé'), findsOneWidget);
    expect(tester.widget<TextField>(field('Nom')).enabled, isFalse);
    expect(find.text('Ajouter l’objectif'), findsNothing);
    await tapText(tester, 'Réactiver');
    expect(find.text('Espace archivé'), findsNothing);
    expect(tester.widget<TextField>(field('Nom')).enabled, isTrue);
  });

  group('règles de données', () {
    test('adresses de profils sociaux', () {
      expect(
        checkProfileUrl(Platform.instagram, 'https://www.instagram.com/maison.lysa/?igsh=abc').url,
        'https://www.instagram.com/maison.lysa',
      );
      expect(checkProfileUrl(Platform.linkedin, 'https://bf.linkedin.com/company/lysa').url, isNotNull);
      expect(checkProfileUrl(Platform.instagram, 'http://instagram.com/x').problem, ProfileUrlProblem.https);
      expect(
        checkProfileUrl(Platform.instagram, 'https://instagram.com.pirate.bf/x').problem,
        ProfileUrlProblem.domain,
      );
      expect(checkProfileUrl(Platform.facebook, 'https://user:pw@facebook.com/x').problem, ProfileUrlProblem.invalid);
      expect(checkProfileUrl(Platform.tiktok, 'https://www.tiktok.com/').problem, ProfileUrlProblem.noPath);
      expect(handleFromUrl(Platform.tiktok, 'https://www.tiktok.com/@lysa'), '@lysa');
      expect(handleFromUrl(Platform.youtube, 'https://youtube.com/channel/UC1'), isNull);
    });

    test('fiche lue depuis une ligne : cible texte, objectifs triés, profils archivés ignorés', () {
      final w = workspaceDetailFromRow({
        'id': 'w1',
        'name': 'Maison Lysa',
        'type': 'prospect',
        'status': 'active',
        'business_profiles': {'sector_id': 'mode', 'country': 'BF', 'timezone': 'Africa/Ouagadougou'},
        'business_objectives': [
          {'id': 'o2', 'objective': 'B', 'target': '1500.5', 'status': 'active', 'created_at': '2026-12-02'},
          {'id': 'o1', 'objective': 'A', 'target': null, 'status': 'achieved', 'created_at': '2026-12-01'},
        ],
        'social_accounts': [
          {'id': 's1', 'platform': 'Instagram', 'profile_url': 'https://instagram.com/l', 'status': 'active'},
          {'id': 's2', 'platform': 'Facebook', 'profile_url': 'https://facebook.com/l', 'status': 'archived'},
        ],
      }, MemberRole.owner);
      expect(w.objectives.map((o) => (o.id, o.target)), [('o1', null), ('o2', 1500.5)]);
      expect(w.socialAccounts.map((a) => a.id), ['s1']);
      expect(w.canManage, isTrue);
    });

    test('contrôles identiques aux contraintes SQL', () {
      const ok = BusinessProfile(sectorId: 'mode', country: 'BF', timezone: 'Africa/Ouagadougou');
      expect(validateProfile(ok), isNull);
      expect(
        validateProfile(const BusinessProfile(sectorId: 'mode', country: 'BF', timezone: 'X', contactEmail: 'x'))?.kind,
        DataErrorKind.invalid,
      );
      expect(validateObjective(objective: 'A', target: 0), isNull);
      expect(validateObjective(objective: ' ')?.kind, DataErrorKind.invalid);
      expect(validateObjective(objective: 'A', target: -1)?.kind, DataErrorKind.invalid);
      expect(validateObjective(objective: 'A', deadline: '31/01/2027')?.kind, DataErrorKind.invalid);
    });
  });
}
