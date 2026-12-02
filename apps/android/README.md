# Stratéo — application Android (Flutter)

`com.strateo.app`, Android 8 (API 26) et plus. Flutter 3.50.1 / Dart 3.14 ; Material 3 via `material_ui`.

## Lancer

```bash
cd apps/android
flutter pub get
# Configuration PUBLIQUE du projet Supabase (URL + clé publishable, jamais de secret) :
flutter run --dart-define-from-file=../../config/supabase.public.json
```

Sans configuration valide, l'application affiche « Configuration requise » et ne contacte aucun serveur.
Une clé secrète (`sb_secret_…`, JWT `service_role`) est refusée.

## Vérifier

```bash
dart format --output=none --set-exit-if-changed $(find lib test -name '*.dart' ! -name '*.g.dart')
flutter analyze --fatal-infos
flutter test
```

## Organisation

- `lib/config` : configuration publique vérifiée.
- `lib/auth` : authentification (types, règles du mot de passe, messages, passerelle Supabase PKCE, session chiffrée).
- `lib/data` : accès aux données (profils), erreurs traduites.
- `lib/app` : services injectés, état de session (Riverpod), routeur (go_router), thème mémorisé.
- `lib/features` : écrans (accès, coque, accueil, profil, confidentialité, Design System).
- `lib/design` : Design System (tokens générés, thème, composants).
- `test/support/fakes.dart` : doubles en mémoire utilisés par les tests de parcours.

Décisions : ADR-0017 (authentification et navigation) et ADR-0018 (spécificités Android).
