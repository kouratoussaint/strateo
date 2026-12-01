# Suivi de l'avancement — Stratéo

Mis à jour à chaque PR. Légende : ✅ terminé et testé en CI · 🟡 en cours · ⏳ à faire · ⛔ bloqué (intervention du propriétaire).

## Tableau de bord

| # | Phase | État | Commentaire |
|---|---|---|---|
| 1 | Audit du dossier | ✅ | `docs/00-audit-kit.md`, 8 ADR |
| 2 | Initialisation du dépôt | ✅ | Monorepo, documentation, ressources du kit |
| 3 | Environnement technique | ✅ | Node 22, pnpm 10, TypeScript 6.0, Flutter 3.50.1 / Dart 3.14 |
| 4 | Architecture | ✅ | `apps/web`, `apps/android` (`com.strateo.app`, API 26+), `packages/score-engine/{ts,dart}` |
| 5 | Workflows GitHub Actions | 🟡 | 5 workflows de CI actifs + 2 déploiements préparés ; `database-tests`, `database-deploy`, `release` avec la phase 6 |
| 6 | Base de données | ⛔ | Migrations rédigeables en local ; projet distant à décider (ADR-0002) |
| 7 | Design System | 🟡 | Tokens générés CSS/Dart, Inter embarquée, thèmes clair/sombre/système, contrastes AA testés ; composants et SVG du logo à faire |
| 8 | Moteur Stratéo Core | 🟡 | `score-engine` TS + Dart terminé (parité bit à bit) ; autres moteurs à faire |
| 9–15 | Modules, interfaces, motion, recette, APK, Web, versions | ⏳ | Voir PLAN.md |

## Ce qui fonctionne et est testé

- **Référentiel** : validation par schémas JSON + contrôles sémantiques (8 dimensions, 80 critères, sommes des poids, 5 plateformes, 18 règles, 13 secteurs) ; test négatif vérifié.
- **Stratéo Score** (`packages/score-engine`) : scores de dimension et global, couverture au niveau critère (N/A exclu, N/D conservé), seuils de publication 40 % / partiel 80 %, niveaux sur valeur non arrondie, fiabilité indicative, validation stricte des entrées, comparaison d'audits recalculée sur l'intersection, formatage français.
  - TypeScript : 54 tests (fixtures du kit, 22 cas critère calculés à la main, 13 cas d'affichage, 8 comparaisons, propriétés sur 500 cas aléatoires). Tests de mutation : les fixtures détectent les formules erronées.
  - Dart : 50 tests dont **parité stricte bit à bit sur 200 cas** générés par le moteur TS.
- **Web** : squelette React/Vite/TS, thème clair par défaut/sombre/système mémorisé, lien d'évitement, police Inter locale ; 6 tests ; build 221 Ko JS (69 Ko gzip).
- **Android** : squelette Flutter Material 3, thèmes issus des tokens, réduction du mouvement respectée, cibles tactiles ≥ 48 dp ; 11 tests (dont contrastes AA de toutes les paires texte/fond).
- **Sécurité** : aucun secret détecté (gitleaks), `pnpm audit` sans vulnérabilité, actions GitHub épinglées par SHA, permissions minimales.

## Mesures

| Indicateur | Objectif | Mesure |
|---|---|---|
| Tests automatisés | 100 % verts | 121 tests verts en local (54 TS moteur, 6 Web, 50 Dart moteur, 11 Android) |
| Taille APK | < 50 Mo | Mesurée par `android-ci` (résumé du job) |
| Démarrage, score, PDF | < 3 s, < 1 s, < 5 s | Non mesuré (phases 9–12) |

## En attente du propriétaire

| Sujet | Bloque | Détail |
|---|---|---|
| Projet Supabase | Phase 6 (distant), 9 | L'organisation FASOSOFT a 2 projets Coupon Pro IA (1 actif, 1 en pause) ; l'offre gratuite autorise 2 projets actifs. Choisir : y créer `strateo` (empêche de réactiver COUPON PRO IA PROD sans en suspendre un autre) ou créer une nouvelle organisation gratuite. Région proposée : Europe (Paris ou Irlande). |
| SMTP gratuit + domaine d'envoi | Phase 9 | Indispensable : le SMTP intégré n'écrit qu'aux membres de l'équipe. |
| Cloudflare (compte, jeton restreint Pages, ID de compte) | Phase 14 | Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. |
| Clé de signature Android | Phase 13 | Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. |
| Clé Gemini (facultatif) | Phase 8 | IA désactivée par défaut ; usage des données du niveau gratuit à accepter explicitement. |
| Client OAuth Google (facultatif) | Phase 9 | Connexion Google. |
| Validation du SVG du logo | Phase 7 | Icônes d'application, favicon, PDF. |
| Licence du code | — | Dépôt public sans licence = tous droits réservés (ADR-0003). |
| Protection de la branche `main` | — | Paramètre du dépôt à activer (PR + CI obligatoires). |

## Journal

| Date | Changement |
|---|---|
| 2026-12-01 | Audit du kit, plan, ADR 0001–0008, initialisation du monorepo, moteur de score TS/Dart à parité, squelettes Web et Android, CI. |
