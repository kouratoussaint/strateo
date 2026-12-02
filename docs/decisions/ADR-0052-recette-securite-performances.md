# ADR-0052 — Recette de sécurité (fichiers, adresses, données externes) et performances mesurées

- Statut : Acceptée (Web, Android, serveur)
- Date : 2026-12-02
- Contexte : phase 12 (PLAN.md) : « recette complète, tests de sécurité (SSRF, injection de prompt, fichiers malveillants), performances mesurées ; objectifs : APK < 50 Mo, démarrage < 3 s, score < 1 s, PDF < 5 s ». Les protections existantes ont été inventoriées puis attaquées par des tests ; deux failles réelles ont été trouvées.

## Failles trouvées et corrigées

1. **Classeurs XLSX, « bombe zip » à taille annoncée mensongère (Web et Android)** : la protection reposait sur la taille décompressée *annoncée* par l'archive. Un fichier qui annonce 1 Ko et produit 200 Mo était entièrement décompressé avant d'être refusé (test écrit d'abord : échec sur l'ancien code des deux plateformes). Correction : lecteur ZIP contrôlé (`zip.ts`, `zip.dart`, parité) : répertoire central vérifié ; seulement les entrées stockées ou deflate, sans chiffrement ni ZIP64 ; décompression par morceaux de 4 Ko arrêtée dès que le budget de 50 Mo (partagé par les entrées lues) est dépassé. Les tailles annoncées ne sont plus crues.
2. **Images, « bombe de décompression » (Web et Android)** : les dimensions des visuels, des images de l'outil Visuel et des logos étaient vérifiées *après* le décodage complet ; une image de quelques Ko annonçant 30 000 × 30 000 pixels aurait été décodée d'abord (plusieurs Go). Correction : dimensions lues dans l'en-tête sans décodage (`image-header.ts`, `image_header.dart` : PNG, JPEG avec segments EXIF, WebP VP8, VP8L et VP8X, GIF) et refus au-delà de 8 192 px de côté ou 40 mégapixels, avant tout décodage ; poids limité à 30 Mo pour les visuels ; même contrôle avant la lecture du texte d'une capture sur le Web (Android le faisait déjà dans `Ocr.kt`).

## Protections confirmées par des tests

3. **SSRF** : la fonction `social-search` n'appelle que `https://www.googleapis.com/youtube/v3/…` ; une adresse saisie n'est jamais appelée, seulement analysée pour en extraire un identifiant ou un nom de chaîne YouTube. 13 saisies hostiles testées (métadonnées du cloud, localhost, IPv6, `file:`, `gopher:`, `javascript:`, faux sous-domaines, `@` dans l'adresse, IP en hexadécimal, chemins `..`). La passerelle IA n'appelle que les fournisseurs configurés côté serveur (tests existants).
4. **Injection dans les données externes** : un texte de YouTube contenant des consignes (« ignore les consignes… »), du HTML ou des caractères d'orientation reste une donnée : nettoyé des caractères invisibles et de contrôle, borné, jamais interprété ; affiché comme du texte (test : aucun élément `img`, `script` ou `b` créé, aucun code exécuté). La passerelle IA traite déjà les textes importés comme des données échappées (test existant).
5. **Règle de code (Web)** : `eval`, `new Function`, URL `javascript:`, `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`, `insertAdjacentHTML` et `document.write` interdits par ESLint (une exception annotée : le test qui exécute le service worker produit par le build).
6. **PDF** : décompression déjà bornée au fil de l'eau (20 Mo par flux, 60 Mo au total), pages et objets limités ; inchangé.

## Performances mesurées (objectifs de PLAN.md)

| Objectif | Mesure | Où |
| --- | --- | --- |
| APK < 50 Mo | 43,8 Mo | CI `android-ci` et `android-release` : échec au-delà de 50 Mo |
| Score < 1 s | audit Core complet (1 000 publications, 20 visuels) : médiane 92 ms (TS), 162 ms (Dart, JIT) | tests de performance des moteurs, seuil 1 s |
| PDF < 5 s | rapport de 24 recommandations : 336 ms (Web), 354 ms (Android) | tests existants du rapport, seuil 5 s |
| Démarrage < 3 s, Web | build de production, cache vide, 412 px, processeur ralenti ×4, 4G (9 Mbit/s, 60 ms) : médiane 1,35 s | Playwright dans Chromium en CI, seuil 3 s |
| Démarrage < 3 s, Android | première image de Stratéo signalée au système (`reportFullyDrawn`, « Fully drawn ») ; démarrage à froid sur émulateur API 34 (rendu logiciel) : médiane 1,16 s sur 5 lancements | workflow manuel `android-performance`, seuil 3 s ; à confirmer sur un téléphone |

## Conséquences

- Tests : archives hostiles et images hostiles (Web et Android), 7 images réelles de référence partagées (`tests/fixtures/images`), SSRF et textes hostiles (fonction et Web), performance des moteurs (TS et Dart), démarrage Web.
- L'appel `reportFullyDrawn` sert aussi les statistiques de démarrage du Play Store, le jour où l'application y sera publiée.
