import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_app/app/app.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/config/supabase_config.dart';
import 'package:strateo_app/data/profiles.dart';

import 'support/fakes.dart';

Future<Fakes> start(WidgetTester tester, {Fakes? fakes, bool reduceMotion = false}) async {
  final f = fakes ?? Fakes();
  // Écran de téléphone de référence (S22 Ultra : 412 × 915 dp).
  tester.view.physicalSize = const Size(412 * 3, 915 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MediaQuery(
      data: MediaQueryData(disableAnimations: reduceMotion, size: const Size(412, 915)),
      child: StrateoApp(services: f.services),
    ),
  );
  await tester.pumpAndSettle();
  return f;
}

Fakes signedIn({String name = 'Awa Ouédraogo'}) {
  final f = Fakes();
  final account = f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: name);
  f.onboard(account);
  f.auth.restore(account);
  return f;
}

Finder field(String label) => find.byWidgetPredicate(
  (w) => w is TextField && (w.decoration?.labelText == label || w.decoration?.labelText == '$label *'),
);

Future<void> type(WidgetTester tester, String label, String value) async {
  await tester.enterText(field(label), value);
  await tester.pump();
}

Future<void> tapText(WidgetTester tester, String text) async {
  // Les listes ne construisent que la partie visible : faire défiler jusqu'au texte si besoin.
  if (find.text(text).evaluate().isEmpty) {
    await tester.scrollUntilVisible(find.text(text), 200, scrollable: find.byType(Scrollable).first);
  }
  await tester.ensureVisible(find.text(text).last);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).last);
  await tester.pumpAndSettle();
}

String allText(WidgetTester tester) => tester.widgetList<Text>(find.byType(Text)).map((t) => t.data ?? '').join(' ');

void main() {
  group('accès sans session', () {
    testWidgets('ouvre la connexion puis l’accueil après identification', (tester) async {
      final f = Fakes();
      f.onboard(f.auth.addAccount('awa@exemple.bf', 'Motdepasse1', displayName: 'Awa'));
      await start(tester, fakes: f);
      expect(find.text('Connexion'), findsOneWidget);
      await type(tester, 'Adresse e-mail', 'awa@exemple.bf');
      await type(tester, 'Mot de passe', 'Motdepasse1');
      await tapText(tester, 'Se connecter');
      expect(find.text('Bonjour Awa'), findsOneWidget);
    });

    testWidgets('message clair pour des identifiants incorrects, sans code technique', (tester) async {
      final f = Fakes()..auth.addAccount('awa@exemple.bf', 'Motdepasse1');
      await start(tester, fakes: f);
      await type(tester, 'Adresse e-mail', 'awa@exemple.bf');
      await type(tester, 'Mot de passe', 'mauvais');
      await tapText(tester, 'Se connecter');
      expect(find.text('Adresse e-mail ou mot de passe incorrect.'), findsOneWidget);
      expect(allText(tester), isNot(contains('invalid_credentials')));
    });

    testWidgets('refuse une adresse mal formée avant tout appel', (tester) async {
      final f = await start(tester);
      await type(tester, 'Adresse e-mail', 'awa');
      await type(tester, 'Mot de passe', 'Motdepasse1');
      await tapText(tester, 'Se connecter');
      expect(find.textContaining('Saisissez une adresse e-mail valide'), findsOneWidget);
      expect(f.auth.callsOf('signIn'), isEmpty);
    });

    testWidgets('propose de renvoyer l’e-mail de confirmation', (tester) async {
      final f = Fakes()..auth.addAccount('awa@exemple.bf', 'Motdepasse1', confirmed: false);
      await start(tester, fakes: f);
      await type(tester, 'Adresse e-mail', 'awa@exemple.bf');
      await type(tester, 'Mot de passe', 'Motdepasse1');
      await tapText(tester, 'Se connecter');
      expect(find.textContaining('pas encore confirmée'), findsOneWidget);
      await tapText(tester, 'Renvoyer l’e-mail de confirmation');
      expect(find.text('E-mail renvoyé'), findsOneWidget);
      expect(f.auth.callsOf('resendConfirmation'), [
        ['awa@exemple.bf'],
      ]);
    });

    testWidgets('signale un lien reçu par e-mail inutilisable', (tester) async {
      final f = await start(tester);
      f.auth.emit(const AuthEvent(linkError: AuthErrorKind.linkInvalid));
      await tester.pumpAndSettle();
      expect(find.text('Lien inutilisable'), findsOneWidget);
      expect(find.textContaining('n\'est plus valide'), findsOneWidget);
      await tapText(tester, 'Fermer');
      expect(find.text('Lien inutilisable'), findsNothing);
    });
  });

  group('inscription', () {
    testWidgets('valide chaque champ avant d’appeler le serveur', (tester) async {
      final f = await start(tester);
      await tapText(tester, 'Créer un compte');
      await type(tester, 'Mot de passe', 'court');
      await type(tester, 'Confirmer le mot de passe', 'autre');
      await tapText(tester, 'Créer mon compte');
      for (final message in [
        'Indiquez votre nom ou celui de votre activité.',
        'Saisissez une adresse e-mail valide, par exemple nom@domaine.com.',
        'Le mot de passe ne respecte pas encore toutes les règles ci-dessous.',
        'Les deux mots de passe ne sont pas identiques.',
        'Vous devez accepter les conditions pour créer un compte.',
      ]) {
        expect(find.text(message), findsOneWidget, reason: message);
      }
      expect(f.auth.callsOf('signUp'), isEmpty);
    });

    testWidgets('affiche les règles du mot de passe pendant la saisie', (tester) async {
      await start(tester);
      await tapText(tester, 'Créer un compte');
      await type(tester, 'Mot de passe', 'Abcdefghi1');
      expect(find.bySemanticsLabel(RegExp(r': respectée$')), findsNWidgets(5));
    });

    testWidgets('crée le compte et répond de façon neutre', (tester) async {
      final f = Fakes()..auth.addAccount('awa@exemple.bf', 'Ancien1motdepasse');
      await start(tester, fakes: f);
      await tapText(tester, 'Créer un compte');
      await type(tester, 'Nom affiché', '  Awa  ');
      await type(tester, 'Adresse e-mail', 'awa@exemple.bf');
      await type(tester, 'Mot de passe', 'Motdepasse1');
      await type(tester, 'Confirmer le mot de passe', 'Motdepasse1');
      await tester.ensureVisible(find.byType(Checkbox));
      await tester.tap(find.byType(Checkbox));
      await tapText(tester, 'Créer mon compte');
      expect(find.text('Vérifiez votre boîte de réception'), findsOneWidget);
      expect(find.textContaining('Si l’adresse awa@exemple.bf peut être utilisée'), findsOneWidget);
      expect(f.auth.callsOf('signUp'), [
        ['awa@exemple.bf', '  Awa  '],
      ]);
    });

    testWidgets('explique un refus du serveur', (tester) async {
      final f = Fakes()..auth.failNext['signUp'] = AuthErrorKind.emailNotAuthorized;
      await start(tester, fakes: f);
      await tapText(tester, 'Créer un compte');
      await type(tester, 'Nom affiché', 'Awa');
      await type(tester, 'Adresse e-mail', 'awa@exemple.bf');
      await type(tester, 'Mot de passe', 'Motdepasse1');
      await type(tester, 'Confirmer le mot de passe', 'Motdepasse1');
      await tester.ensureVisible(find.byType(Checkbox));
      await tester.tap(find.byType(Checkbox));
      await tapText(tester, 'Créer mon compte');
      expect(find.textContaining('L\'envoi d\'e-mails n\'est pas encore ouvert'), findsOneWidget);
    });

    testWidgets('donne accès aux règles de confidentialité', (tester) async {
      await start(tester);
      await tapText(tester, 'Créer un compte');
      await tapText(tester, 'Lire les règles de confidentialité');
      expect(find.text('Confidentialité et utilisation'), findsOneWidget);
      expect(find.textContaining('jamais le mot de passe d’un réseau social'), findsOneWidget);
    });
  });

  group('mot de passe', () {
    testWidgets('demande de lien : réponse neutre', (tester) async {
      final f = await start(tester);
      await tapText(tester, 'Mot de passe oublié ?');
      await type(tester, 'Adresse e-mail', 'inconnu@exemple.bf');
      await tapText(tester, 'Envoyer le lien');
      expect(find.textContaining('Si un compte existe pour cette adresse'), findsOneWidget);
      expect(f.auth.callsOf('requestPasswordReset'), [
        ['inconnu@exemple.bf'],
      ]);
    });

    testWidgets('lien de réinitialisation : nouveau mot de passe puis nouvelle connexion', (tester) async {
      final f = await start(tester);
      final account = f.auth.addAccount('awa@exemple.bf', 'Ancien1motdepasse');
      f.auth.emit(
        AuthEvent(
          user: AuthUser(id: account.id, email: account.email),
          passwordRecovery: true,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Nouveau mot de passe'), findsOneWidget);
      await type(tester, 'Nouveau mot de passe', 'Nouveau1motdepasse');
      await type(tester, 'Confirmer le nouveau mot de passe', 'Nouveau1motdepasse');
      await tapText(tester, 'Enregistrer le mot de passe');
      expect(find.text('Mot de passe modifié'), findsOneWidget);
      expect(find.text('Connexion'), findsOneWidget);
      expect(account.password, 'Nouveau1motdepasse');
      expect(f.auth.currentUser, isNull);
    });
  });

  group('application connectée', () {
    testWidgets('accueil et seulement les modules disponibles', (tester) async {
      await start(tester, fakes: signedIn());
      expect(find.text('Bonjour Awa Ouédraogo'), findsOneWidget);
      final labels = tester.widgetList<NavigationDestination>(find.byType(NavigationDestination)).map((d) => d.label);
      expect(labels, ['Accueil', 'Audits', 'Conseils', 'Outils', 'Profil']);
      for (final future in ['Clients', 'Notifications', 'Coach IA', 'Calendrier éditorial', 'Studio']) {
        expect(find.text(future), findsNothing);
      }
      expect(allText(tester), isNot(matches(RegExp(r'\d+\s*/\s*100|%'))));
    });

    testWidgets('modifie le nom affiché et signale les erreurs', (tester) async {
      final f = await start(tester, fakes: signedIn());
      await tapText(tester, 'Profil');
      expect(find.text('awa@exemple.bf'), findsOneWidget);
      await type(tester, 'Nom affiché', '  ');
      await tapText(tester, 'Enregistrer');
      expect(find.text('Le nom affiché ne peut pas être vide.'), findsOneWidget);
      f.profiles.failNext = DataErrorKind.network;
      await type(tester, 'Nom affiché', 'Awa O.');
      await tapText(tester, 'Enregistrer');
      expect(find.textContaining('Vérifiez votre accès à Internet'), findsOneWidget);
      await tapText(tester, 'Enregistrer');
      expect(find.text('Nom enregistré'), findsOneWidget);
      await tapText(tester, 'Accueil');
      expect(find.text('Bonjour Awa O.'), findsOneWidget);
    });

    testWidgets('thème sombre par défaut (ADR-0055), puis clair et système, mémorisé', (tester) async {
      final f = await start(tester, fakes: signedIn());
      MaterialApp app() => tester.widget<MaterialApp>(find.byType(MaterialApp));
      expect(app().themeMode, ThemeMode.dark);
      await tapText(tester, 'Profil');
      await tapText(tester, 'Clair');
      expect(app().themeMode, ThemeMode.light);
      expect(f.themeStore.read(), ThemeMode.light);
      await tapText(tester, 'Système');
      expect(app().themeMode, ThemeMode.system);
      expect(f.themeStore.read(), ThemeMode.system);
    });

    testWidgets('déconnexion : le compte suivant ne voit pas les données du précédent', (tester) async {
      final f = signedIn(name: 'Awa');
      final other = f.auth.addAccount('ali@exemple.bf', 'Motdepasse2', displayName: 'Ali');
      f.onboard(other, mode: AccountMode.smm, name: 'Client d’Ali');
      await start(tester, fakes: f);
      expect(find.text('Bonjour Awa'), findsOneWidget);
      await tester.tap(find.byTooltip('Profil et paramètres'));
      await tester.pumpAndSettle();
      await tapText(tester, 'Se déconnecter');
      expect(find.text('Connexion'), findsOneWidget);
      await type(tester, 'Adresse e-mail', other.email);
      await type(tester, 'Mot de passe', 'Motdepasse2');
      await tapText(tester, 'Se connecter');
      expect(find.text('Bonjour Ali'), findsOneWidget);
      expect(find.textContaining('Awa'), findsNothing);
    });

    testWidgets('suit une session fermée ailleurs (expiration)', (tester) async {
      final f = await start(tester, fakes: signedIn());
      f.auth.emit(const AuthEvent());
      await tester.pumpAndSettle();
      expect(find.text('Connexion'), findsOneWidget);
    });
  });

  group('accessibilité et préférences système', () {
    for (final (name, make) in [('connexion', Fakes.new), ('accueil', signedIn)]) {
      testWidgets('$name : cibles tactiles, libellés et contraste', (tester) async {
        final handle = tester.ensureSemantics();
        await start(tester, fakes: make());
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        handle.dispose();
      });
    }

    testWidgets('respecte la réduction du mouvement', (tester) async {
      await start(tester, fakes: signedIn(), reduceMotion: true);
      expect(find.text('Bonjour Awa Ouédraogo'), findsOneWidget);
      expect(tester.binding.hasScheduledFrame, isFalse);
    });

    testWidgets('build sans configuration : écran explicatif, aucun appel', (tester) async {
      await tester.pumpWidget(const UnconfiguredApp(problem: ConfigProblem.secretKey));
      expect(find.text('Configuration requise'), findsOneWidget);
      expect(find.textContaining('Une clé secrète a été fournie au client'), findsOneWidget);
    });
  });
}
