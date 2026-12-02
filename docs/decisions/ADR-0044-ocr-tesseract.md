# ADR-0044 — Lecture du texte des captures (OCR) : Tesseract sur l'appareil, Web et Android

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : phase 9, « imports image » et preuve « OCR » de `04-score.md` (coefficient 0,60–0,90). Trois options présentées au propriétaire le 2026-12-02 : Tesseract partout (libre, résultats identiques), ML Kit sur Android (gratuit mais non libre, différent du Web), pas d'OCR. **Choix du propriétaire : Tesseract partout.**

## Décision

1. **Moteur** : Tesseract (LSTM), langue française, données `4.0.0_best_int` (≈ 0,7 Mo compressées).
   - Web : `tesseract.js` 7.0.0 et `tesseract.js-core` 7.0.0 (Apache-2.0), données `@tesseract.js-data/fra` 1.0.0 (paquet MIT, données Tesseract Apache-2.0). Vérifiés : licences, absence de vulnérabilité connue (`pnpm audit`), scripts d'installation non exécutés.
   - Android : Tesseract4Android 4.9.0 (Apache-2.0, publié sur JitPack seulement : dépôt restreint à ce groupe dans Gradle), appelé par un canal de plateforme minimal (`MainActivity.kt`, `Ocr.kt`) ; même fichier de langue, décompressé dans `assets/tessdata` et copié une fois dans le dossier privé de l'application. Les lignes lues (texte, confiance, position, paragraphe) sont regroupées en Dart avec les mêmes règles que le Web.
2. **Aucun service tiers** : le module de lecture et les données de langue sont **servis par l'application elle-même** (`/ocr/…`), jamais par un CDN ; chargés **seulement au premier usage** (environ 2 Mo transférés), puis gardés par le service worker et le navigateur. L'image n'est pas envoyée.
3. **Usage** : depuis l'import de textes de l'audit (ADR-0036), une **capture d'écran** (PNG, JPEG, WebP) est lue sur l'appareil ; ses paragraphes sont proposés comme bio ou légendes avec leur **confiance de lecture**, à vérifier et corriger avant usage (confiance sous 70 % signalée).
4. **Source et provenance** : textes vérifiés et corrigés par l'utilisateur → source « saisie », comme les textes d'un PDF ; la provenance indique la capture, la lecture par OCR, la confiance moyenne et l'empreinte du fichier.
5. **Pas de valeur numérique devinée** : l'OCR ne remplit pas les statistiques (abonnés, interactions) ; un chiffre mal lu fausserait un critère sans que l'utilisateur le voie.

## Conséquences

- Taille : aucune sur le chargement initial du Web ; environ 12 Mo de fichiers OCR hébergés (trois variantes du moteur selon le processeur, une seule téléchargée).
- Tests : conversion des résultats de Tesseract (paragraphes, confiance, texte normalisé), parcours d'import avec un moteur simulé, et lecture réelle d'une image de référence par Tesseract en Node (mêmes fichiers que ceux servis).
- Android : environ 6 Mo de bibliothèques natives par architecture ; les bibliothèques x86 32 bits sont écartées et les bibliothèques natives sont compressées dans l'APK. La lecture réelle n'est vérifiée qu'à la compilation en CI (pas d'appareil Android ici) : essai sur téléphone prévu à la recette (phase 12–13).
- PDF scannés : pages extraites et lues de même (ADR-0047). À suivre : zones de texte proposées par l'OCR pour VISUAL_007 (ADR-0043).
