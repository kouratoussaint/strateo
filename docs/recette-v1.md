# Recette V1 — critères d'acceptation et preuves

Grille de la phase 12 (PLAN.md) : chaque critère de `docs/specifications/07-recette-roadmap.md` et les tests automatisés qui le prouvent, exécutés par la CI à chaque modification. Mise à jour : 2 décembre 2026 (version `0.1.0-alpha.7`). Ce qui demande un appareil réel ou une décision du propriétaire est indiqué à la fin.

Chemins : Web `apps/web/src/…`, Android `apps/android/test/…`, base `supabase/tests/database/…`, moteurs `packages/<moteur>/{ts,dart}/test/…`, navigateur `apps/web/reflow/…`.

## Critères d'acceptation

| Critère | Preuves (tests) |
| --- | --- |
| Créer deux clients isolés | Base `002-workspaces`, `003-isolation` (deux comptes, aucune lecture ni écriture croisée), `008-creation-espace` ; Web `pages/OnboardingPage.test.tsx`, `pages/WorkspacePage.test.tsx`, `pages/AuditsPage.test.tsx` ; Android `onboarding_test.dart`, `workspaces_test.dart` |
| Importer image, CSV, XLSX, PDF textuel | Web `imports/imports.test.ts`, `features/imports/ImportPosts.test.tsx`, `imports/pdf.test.ts`, `imports/pdf-images.test.ts`, `imports/account.test.ts`, `pages/NewAuditPage.test.tsx` (visuels, textes d'un PDF, captures lues) ; Android `imports_test.dart`, `pdf_reader_test.dart`, `pdf_images_test.dart`, `account_import_test.dart`, `ocr_test.dart`, `audit_test.dart` |
| Confirmer les données | Étape « Vérification » et attestation des sources, données lues signalées : Web `pages/NewAuditPage.test.tsx` ; Android `audit_test.dart` |
| Audit Core sans clé IA | Moteur d'audit `audit-engine/{ts,dart}` (critères notés sans IA) ; passerelle IA `ai-gateway/ts/test/gateway.test.ts` (« IA désactivée par défaut : mode Core, aucun appel ») ; tous les parcours d'audit Web et Android tournent sans IA |
| Score reproductible, couverture exacte | `score-engine/{ts,dart}` : jeux de référence, parité TS/Dart, propriétés sur 500 cas (bornes, indépendance de l'ordre) ; `audit-engine` : corpus de parité de 60 audits identiques en TS et en Dart |
| Preuve par observation | Chaque critère évalué et chaque fait portent leurs preuves (`audit-engine/ts/test/audit.test.ts`) ; rapport « sources dédupliquées, méthode et limites » (Web `report/report.test.ts`, Android `report_test.dart`) |
| Conseil actionnable | `recommendation-engine/ts/test/rules.test.ts` (164 règles : action, indicateur, priorité, effort), `engine.test.ts`, parité Dart |
| Plan d'action et PDF | Web `features/plan/PlanSection.test.tsx`, `features/plan/plan.test.ts`, `report/report.test.ts`, `features/report/ReportButton.test.tsx` ; Android `plan_test.dart`, `report_test.dart` ; base `010-plan-action` |
| Historique | Web `features/history/history.test.tsx` ; Android `history_test.dart` ; base `011-suppression-audit` |
| Hors connexion, reprise sans doublon | Web `offline/offline.test.tsx`, `offline/outbox.test.ts`, `offline/query-cache.test.tsx`, `features/plan/plan-offline.test.tsx` ; Android `offline_test.dart`, `plan_offline_test.dart`, `read_cache_test.dart` ; base `009-enregistrement-audit` (identifiant fixe, aucun doublon), `013-version-taches` |
| Quota atteint sans frais | Passerelle IA (« quotas : limite nulle ou épuisée → mode Core, jamais de dépassement ») ; recherche YouTube : base `017-connecteurs`, `social-search/ts/test/handler.test.ts` (refus explicite, aucune bascule payante) |
| Suppression et export | Web `features/account/account.test.tsx` ; Android `account_test.dart` ; base `011-suppression-audit`, `012-suppression-compte` |
| Aucune fuite entre clients | Base `003-isolation`, `006-stockage` (fichiers), `014-kit-de-marque`, `015-notifications`, `016-administration` (vue agrégée seulement) |
| Thèmes et accessibilité | Web `theme/tokens.test.ts`, axe dans les tests de pages, `reflow/reflow.e2e.ts` (19 écrans à 320 et 640 px dans Chromium) ; Android `contrast_test.dart`, `design_system_test.dart`, `text_scale_test.dart` (18 parcours, texte à 200 %), `back_test.dart` |
| Animations et sons réglables | Web `settings/settings.test.tsx`, `reflow/motion.e2e.ts` (durées et réduction du mouvement mesurées dans Chromium) ; Android `comfort_test.dart`, `motion_test.dart` |

## Cas à tester

| Cas | Preuves |
| --- | --- |
| Fichiers invalides ou malveillants | Archives hostiles (taille mensongère, chiffrement, ZIP64) : `imports/imports.test.ts`, `imports_test.dart` ; bombes d'images : `lib/image-header.test.ts`, `image_header_test.dart` ; PDF endommagés et bombes de compression : `imports/pdf.test.ts`, `pdf_reader_test.dart` |
| Valeurs nulles | « Un N/D ne vaut jamais 0 » : `score-engine` (propriétés), `analytics-engine` (propriétés), rapport (« N/D jamais remplacé par 0 ») |
| Divisions par zéro | `analytics-engine/ts/test/properties.test.ts` : toute valeur disponible est finie sur 500 scénarios (portée ou abonnés nuls compris), N/D sinon |
| Injection de consignes | `ai-gateway/ts/test/request.test.ts` (consigne cachée dans un texte importé : donnée échappée) ; `social-search/ts/test/security.test.ts` ; Web `pages/NewAuditPage.test.tsx` (noms hostiles affichés comme du texte) ; ESLint (aucun HTML brut, aucun `eval`) |
| SSRF | `social-search/ts/test/security.test.ts` (13 adresses hostiles : seule l'API officielle de YouTube est appelée) ; passerelle IA (fournisseurs configurés côté serveur seulement) |
| Accès non autorisé | Base `003-isolation`, `005-plateforme`, `016-administration` ; Web `auth/auth.test.ts`, `pages/AdminPage.test.tsx` ; passerelle IA (« accès refusé hors de l'espace ») |
| Interruption du réseau | Tests hors connexion ci-dessus ; passerelle IA (délai dépassé, erreurs du fournisseur) ; recherche YouTube (erreurs de Google traduites) |
| Données partielles | Score partiel sous 80 % de couverture (jeux de référence `tests/fixtures/score`) ; liste de publications incomplète sans mesure de volume ni de rythme (`analytics-engine`) ; lecture YouTube incomplète signalée (`social-search`) |

## Objectifs mesurés

| Objectif | Mesure | Garde-fou |
| --- | --- | --- |
| APK < 50 Mo | 43,8 Mo | `android-ci`, `android-release` : échec au-delà |
| Démarrage < 3 s (Web) | 1,1 s en CI (build de production, cache vide, processeur ×4, 4G) | `reflow/startup.e2e.ts` |
| Démarrage < 3 s (Android) | 1,16 s : médiane de 5 démarrages à froid sur émulateur API 34 (rendu logiciel), jusqu'à la première image de Stratéo | workflow `android-performance` (manuel), seuil 3 s |
| Score < 1 s | audit Core complet de 1 000 publications : 92 ms (TS), 162 ms (Dart) | tests de performance des moteurs |
| PDF < 5 s | 336 à 522 ms selon la machine (Web et Android) | tests du rapport |
| Images 100–300 Ko si lisibles | logos réduits à 400 px et 200 Ko au plus ; visuels analysés sur l'appareil, jamais envoyés | `brand/logo.test.ts`, `brand_test.dart` |

## Hors de la portée des tests automatisés

- Essai sur un téléphone réel : installation de l'APK, démarrage, lecture de texte d'une capture (Tesseract sur l'appareil), sons et vibrations (phase 13).
- Envoi réel des e-mails d'authentification par Brevo (vérifié par le propriétaire).
- Connecteurs Facebook et Instagram : en attente de l'application Meta du propriétaire.
