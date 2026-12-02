# ADR-0043 — Contraste du texte des visuels (VISUAL_007) : zones indiquées par l'utilisateur, mesurées sur l'appareil

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : ADR-0035 (« À suivre : zones de texte des visuels (contraste, VISUAL_007) et OCR »). Le moteur visuel mesure déjà le contraste WCAG d'une zone (`regionContrast` : seuil d'Otsu, rapport entre les couleurs moyennes des deux classes) et le moteur d'audit attend des zones mesurées (`TextRegionData`), qui donnent `visual.low_text_contrast_share` (VISUAL_007, base « norme » : 4,5:1). Il manquait le moyen de **désigner** ces zones. Une détection automatique demanderait une bibliothèque d'OCR (décision du propriétaire en attente : taille de l'application, licence).

## Décision

1. **La zone est indiquée par l'utilisateur** sur chaque visuel de l'audit (5 zones au plus par visuel) : tracé au doigt ou à la souris sur l'aperçu, ou saisie au clavier de la position et de la taille en pourcentage de l'image. Aucune bibliothèque ajoutée.
2. **Mesure sur l'appareil** : l'image est relue localement (fichier gardé en mémoire le temps de la saisie, jamais envoyé ni enregistré) ; la zone est convertie en pixels de l'image d'origine et mesurée par `regionContrast`. Une zone uniforme (aucun texte distinct) est signalée « non mesurable » et ne compte pas ; une zone de plus de 4 millions de pixels est refusée (« réduisez la zone »).
3. **Données conservées** : position et taille en pixels, rapport de contraste, mesurable ou non. La provenance cite le visuel et la zone ; source « capture d'écran » (comme les visuels, ADR-0035).
4. **Affichage** : rapport tronqué au dixième (une valeur sous 4,5 n'est jamais affichée 4,5) avec la mention « conforme (4,5:1 au moins) » ou « sous 4,5:1 » ; la vérification résume « N zone(s) mesurée(s), dont M sous 4,5:1 ». Sans zone indiquée, VISUAL_007 reste N/D.
5. Si le fichier n'est plus disponible (page rechargée), les zones déjà mesurées restent ; pour en ajouter, il faut ajouter de nouveau le visuel.

## Conséquences

- VISUAL_007 devient notable sans IA ni OCR ; l'OCR, s'il est retenu, pourra proposer des zones que l'utilisateur confirme.
- Android à parité : tracé au doigt sur l'aperçu ou saisie, octets du fichier gardés en mémoire le temps de la saisie, décodage dans un isolat, mêmes règles, messages et provenances ; mêmes cas de test que le Web.
- Limite assumée : la mesure dépend de la zone choisie (une zone qui déborde du texte sur un fond varié peut fausser le rapport) ; l'aide à la saisie le rappelle.
