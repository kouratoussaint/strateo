# Plan de développement — Stratéo V1 (MVP)

> Votre stratégie digitale, intelligemment.

Référentiel : `docs/specifications/` (kit v1.0) corrigé par `docs/00-audit-kit.md`. Décisions : `docs/decisions/`. Avancement : `SUIVI.md`.

## Principes de livraison
- Petites PR testables ; `main` protégée ; une phase n'est « terminée » que si ses tests (unitaires, intégration, sécurité, accessibilité) passent en CI et que la documentation est à jour.
- Moteur déterministe avant l'IA ; Core toujours disponible.
- 0 FCFA de services techniques : uniquement offres gratuites vérifiées ; aucune activation payante sans accord écrit du propriétaire.
- Aucune statistique inventée ; N/D ≠ 0 ; aucune fonction future visible.

## Phases

| # | Phase | Livrables | Critères de fin | Dépend de |
|---|---|---|---|---|
| 1 | Audit du dossier | `docs/00-audit-kit.md`, ADR 0001–0008 | Incohérences listées et tranchées | — |
| 2 | Initialisation du dépôt | Arborescence, README, CLAUDE.md, PLAN, SUIVI, `.env.example`, ressources du kit | Premier commit sur `main` | 1 |
| 3 | Environnement technique | Node 22 + pnpm 10, Flutter 3.50.1, Supabase CLI (local), Wrangler | Builds locaux et CI reproductibles | 2 |
| 4 | Architecture | `apps/web` (React/Vite/TS), `apps/android` (Flutter, `com.strateo.app`, API 26+), `packages/score-engine/{ts,dart}` | Les deux apps compilent et passent leurs tests | 3 |
| 5 | Workflows GitHub Actions | `web-ci`, `android-ci`, `engine-tests`, `framework-validation`, `security-scan` ; puis `database-tests`, `android-release`, `web-deploy`, `database-deploy`, `release` | CI verte ; déploiements conditionnés aux secrets | 4 |
| 6 | Base de données | Migrations SQL des tables V1 (`03-donnees-securite.md`), RLS sur toutes les tables privées, fonction atomique `create_workspace`, Storage privé par espace, seeds de référentiels | Tests pgTAP : IDOR, escalade de rôle, références croisées, accès anonyme, bucket privé | 5 + projet Supabase |
| 7 | Design System | Tokens générés (Dart/TS/CSS), Inter embarquée, Lucide, thèmes clair/sombre/système, composants (boutons, champs, cartes, jauge de score, tags, états vides/erreurs/chargement), SVG du logo **à valider** | Tests de contraste AA, golden tests Flutter, Storybook-like Web | 4 |
| 8 | Moteur Stratéo Core | `score-engine` (fait en phase 4), `analytics-engine` (taux, croissance, fréquence, N/D), `audit-engine` (pipeline et états), `visual-engine` (dimensions, palette, contraste, flou), `editorial-engine` (comptages, regex, CTA, hashtags), `recommendation-engine` (règles structurées, priorité), contrat IA + `ai-gateway` (Core/Gemini/Ollama, quotas, cache) | Parité Dart/TS, 150 règles testées, mode dégradé sans IA | 6, 7 |
| 9 | Modules fonctionnels | Auth (e-mail, confirmation, récupération, Google si configuré), choix du mode, espaces/clients/prospects, brand kit, profils sociaux (URL + import), imports image/CSV/XLSX/PDF textuel avec vérification, audits, conseils, plan d'action, rapports PDF, historique et comparaison, outils (visuel, texte, palette, calculateur), notifications, paramètres, admin (quotas, erreurs, flags), hors connexion (Drift/Dexie + outbox) | Critères d'acceptation de `07-recette-roadmap.md` | 8 |
| 10 | Intégration des interfaces | Tous les écrans de `05-ux-design.md` sur Android et Web, navigation Entreprise/SMM, responsive | Navigation clavier Web, lecteurs d'écran, textes agrandis | 7, 9 |
| 11 | Animations, sons, haptiques | Durées des tokens, réduction du mouvement, 8 sons (désactivés par défaut, volume), haptiques facultatives | Tests des préférences système | 10 |
| 12 | Tests et corrections | Recette complète, tests de sécurité (SSRF, injection de prompt, fichiers malveillants), performances mesurées | Objectifs mesurés : APK < 50 Mo, démarrage < 3 s, score < 1 s, PDF < 5 s | 11 |
| 13 | Compilation de l'APK | APK/AAB signés (clé fournie par le propriétaire), sommes de contrôle | Test sur appareil réel | 12 + keystore |
| 14 | Déploiement Web | Cloudflare Pages (téléversement direct depuis Actions), PWA installable | Bêta accessible, en-têtes de sécurité | 12 + compte Cloudflare |
| 15 | Documentation et versions | Guides utilisateur/admin, notes de version, tags semver, GitHub Releases | Version `v1.0.0-beta.1` publiée | 13, 14 |

## Hors V1 (masqué, feature flags)
V2 : connecteurs officiels Facebook/Instagram/YouTube puis TikTok, benchmarks, portail client, alertes. V3 : coach IA, calendrier éditorial, studio, collaboration. V4 : équipes, programmation, marque blanche. V5 : SEO/Web, vidéo, réputation, WhatsApp Business.

## Interventions du propriétaire (bloquantes)
| Besoin | Phase | Pourquoi |
|---|---|---|
| Choix de l'organisation/emplacement du projet Supabase | 6 | Limite de 2 projets actifs gratuits (ADR-0002) |
| Fournisseur SMTP gratuit + domaine d'envoi | 9 | Le SMTP intégré n'envoie qu'à l'équipe du projet |
| Client OAuth Google (facultatif) | 9 | Connexion Google |
| Compte Cloudflare + jeton API restreint à Pages | 14 | Déploiement Web |
| Clé de signature Android (keystore) | 13 | APK de release |
| Clé API Gemini (facultatif) + décision sur l'usage des données | — | IA générative ; passerelle prête (ADR-0016), désactivée par défaut |
| ~~Validation du SVG du logo~~ | 7 | Fait le 2026-12-01 (`design/branding/vectoriel/`) |
| Licence du code | — | Dépôt public sans licence = tous droits réservés |
| Disponibilité du nom/marque et de `com.strateo.app` | 15 | Avant publication |
