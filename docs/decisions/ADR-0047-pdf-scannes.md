# ADR-0047 — PDF scannés : images des pages extraites sur l'appareil puis lues par Tesseract, Web et Android

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : phase 9. 02-architecture : « PDF scanné : OCR local si disponible, sinon demander captures/texte » ; ADR-0036 et ADR-0044 laissaient « à suivre » les PDF scannés. Le lecteur de PDF textuel répond « aucun texte » pour un document scanné ; Tesseract est déjà embarqué (ADR-0044).

## Décision

1. **Déclenchement** : seulement quand le lecteur de PDF textuel ne trouve aucun texte (`no_text`) ou un texte non décodable (`unreadable`, cas des scans munis d'une couche de texte sans correspondance de caractères). Un PDF textuel lisible n'est jamais lu par OCR.
2. **Extraction maison, à parité stricte** (`readPdfPageImages` dans `apps/web/src/imports/pdf.ts` et `apps/android/lib/imports/pdf.dart`, mêmes jeux d'essai `tests/fixtures/imports/pdf-images`) : pour chacune des **10 premières pages**, la plus grande image réellement peinte (contenu et formulaires parcourus, matrices suivies), essayée de la plus grande à la plus petite (8 au plus) ; images de moins de 32 pixels de côté ou de plus de 40 millions de pixels écartées.
   - JPEG (`DCTDecode`, filtres ASCII éventuels avant) : transmis **tel quel**, décodé ensuite par la plateforme.
   - Flate (prédicteurs PNG et TIFF), RunLength, ASCIIHex, ASCII85 ; gris 1/2/4/8 bits, RVB, CMJN, ICC (1, 3 ou 4 composantes), indexée, espaces nommés, masques, `/Decode [1 0]` : **convertis en niveaux de gris** par formules entières identiques sur les deux plateformes.
   - Non pris en charge (page signalée « non lue ») : CCITT, JBIG2, JPEG 2000, LZW, 16 bits, Lab, Separation/DeviceN.
3. **Orientation** : rotation horaire = orientation de l'image dans la page (vecteur « haut » de sa matrice, multiples de 90°) + `/Rotate` de la page (héritable). Niveaux de gris remis à l'endroit par l'extraction ; JPEG tourné par la plateforme sans rogner : en-tête EXIF d'orientation sur le Web (appliqué par Tesseract ; l'option `rotateRadians` rognait les pages couchées, vérifié), matrice de rotation du bitmap sur Android (`Ocr.kt`).
4. **Lecture** : chaque page est lue sur l'appareil par le moteur de l'ADR-0044 (PNG pour les niveaux de gris, encodé localement) ; une page illisible n'arrête pas les autres ; module indisponible : arrêt avec le message habituel. Paragraphes proposés avec leur page et leur confiance, vérifiés et corrigés avant usage ; aucun chiffre tiré de l'OCR.
5. **Signalements** : pages sans image lisible (« Pages 2 et 5 : pas d'image lisible… »), pages au-delà de la dixième, paragraphes limités à 200, texte reconnu automatiquement à comparer avec le document. Sans aucune image lisible : message orientant vers les captures ou la saisie.
6. **Provenance** : « du PDF scanné « nom » lu sur l'appareil par reconnaissance de texte (OCR, confiance moyenne N %), empreinte SHA-256 … » ; source « saisie », comme les captures. Rien n'est envoyé ni conservé hors de l'audit.
7. **Limites de sécurité** inchangées (ADR-0036) : 10 Mo, décompression bornée par flux et au total (« bombes » refusées), 200 pages, rien n'est exécuté ni suivi. Android : extraction et encodage dans un isolat, lecture dans le fil natif dédié.

## Conséquences

- Jeux d'essai générés par `scripts/pdf/generer_fixtures_images.py` (bibliothèque standard, résultats calculés indépendamment) : JPEG, filtres enchaînés et rotations, prédicteurs, binaire inversé, couleurs, plus grande image, pages mêlées, limite de pages, protégé, bombe, pas un PDF. Tests TypeScript et Dart sur le même `expected.json` (empreintes des pixels).
- Lecture réelle par Tesseract en CI (Node) d'un PDF scanné de référence (`tests/fixtures/imports/ocr/scan.pdf`, `scripts/ocr/generer_fixture_ocr.py`) : page JPEG couchée et page en niveaux de gris tournée de 180°, textes exacts, confiance > 85 %.
- Parcours testés Web et Android avec un moteur simulé : refus, limite, page illisible, rotation transmise, vérification, provenance ; canal natif Android testé (rotation transmise, erreurs).
- Android : rotation du bitmap compilée et vérifiée en CI, essai sur téléphone à la recette (phase 12–13), comme l'OCR des captures.
