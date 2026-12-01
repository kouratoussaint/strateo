# ADR-0012 — Moteur visuel (visual-engine)

**Statut** : Acceptée · 2026-12-01

## Contexte
La dimension « visuel » compte 10 critères (couleurs, qualité technique, contraste, formats, accessibilité…). Le kit exige des mesures explicables, sans service externe pour l'analyse locale, et interdit de noter l'apparence des personnes.

## Décision
1. **Mesures, pas d'appréciation** : le moteur mesure (dimensions, luminance, contraste, écrêtage, netteté, colorimétrie, palette, proximité des couleurs de marque, contraste d'une zone de texte) et ne juge ni l'esthétique ni les personnes représentées. La note d'un critère relève de l'évaluateur (phase 8e).
2. **Entrée** : pixels RGBA 8 bits non prémultipliés décodés par l'application (`ImageByteFormat.rawStraightRgba` sur Flutter, `getImageData` sur le Web). Le décodage JPEG peut différer légèrement selon la plateforme ; le moteur, lui, est déterministe à pixels identiques. Limites : 8 192 px de côté, 40 Mpx.
3. **Arithmétique entière** pour tout ce qui peut l'être : composition sur fond, réduction par moyenne de blocs à 512 px de côté (paramétrable), luminance 8 bits, laplacien, histogrammes, coupe médiane (histogramme 5 bits/canal, ordre total sans dépendre de la stabilité du tri), seuil d'Otsu. Les flottants (luminance WCAG, CIELAB, CIEDE2000) suivent le même ordre d'opérations dans les deux langages ; parité vérifiée à 1e-9.
4. **Formules de référence** : luminance relative et contraste WCAG 2.x ; CIELAB D65 ; CIEDE2000 (Sharma, Wu, Dalal 2005), vérifié sur les paires publiées ; colorimétrie de Hasler et Süsstrunk (2003) ; netteté = variance du laplacien 4-voisins.
5. **Conventions à calibrer** (pilote) : écrêtage = luminance 8 bits ≤ 7 ou ≥ 248 ; couleur « proche » de la marque si ΔE2000 ≤ 10 ; aucun seuil de netteté n'est fixé ici, la valeur dépend du contenu.
6. **Formats recommandés** : `frameworks/visual-formats.json` (20 formats, 5 plateformes, sources et date de vérification, tolérance de rapport 2 %), généré en Dart et TS par `scripts/generate-visual-formats.mjs` et contrôlé en CI. Ces recommandations proviennent de guides tiers à jour ; elles sont à confirmer dans l'aide officielle et ne constituent pas des obligations.
7. **Contraste du texte** : sans OCR, le moteur ne détecte pas le texte ; il mesure le contraste d'une **zone indiquée** (utilisateur ou OCR) en séparant deux classes de luminance (Otsu) et en comparant leurs couleurs moyennes. Résultat approximatif, à présenter comme tel.

## Conséquences
Fixtures calculées par un oracle indépendant (numpy, scikit-image : `scripts/oracles/visual_cases.py`), corpus de parité de 230 cas, test de performance (12 Mpx en moins de 3 s).
