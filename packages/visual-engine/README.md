# Moteur visuel (visual-engine)

Mesures d'image déterministes (ADR-0012), en deux langages à parité (ADR-0007) :

- `ts/` — paquet `@strateo/visual-engine`
- `dart/` — paquet `strateo_visual_engine`

| Fonction | Rôle |
|---|---|
| `analyzeImage(image, options)` | Dimensions, orientation, formats recommandés correspondants, transparence, luminance moyenne, contraste RMS, écrêtage, netteté, colorimétrie, palette dominante, proximité des couleurs de marque. |
| `regionContrast(image, region)` | Contraste WCAG approximatif d'une zone de texte indiquée (seuil d'Otsu). |
| `contrastRatioHex`, `deltaE2000Hex`, `rgbToLab`, `matchFormats` | Outils de couleur et de format. |

Entrée : pixels RGBA 8 bits **non prémultipliés**. Les formats viennent de `frameworks/visual-formats.json` (régénérer avec `node scripts/generate-visual-formats.mjs`).

Tests : `tests/fixtures/visual/cases.json` (oracle numpy/scikit-image) et corpus de parité (`pnpm parity:generate`).
