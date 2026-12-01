# Symbole Stratéo — version vectorielle (VALIDÉE)

> **Statut : validé par le propriétaire le 1er décembre 2026.** `symbole.svg` est le symbole vectoriel officiel : icônes d'application, favicon et rapports PDF en dérivent (`scripts/logo/generer_icones.py`).
> Il ne doit pas être redessiné ni retouché ; toute évolution repart du logo d'origine (`../symbole_original_reference.png`) et passe par une nouvelle validation.

## Méthode (aucun dessin à main levée)
Le script `scripts/logo/vectoriser_symbole.py` reconstruit le symbole **à partir des pixels** de l'original :
1. Agrandissement ×8 (Lanczos) et séparation du fond.
2. Séparation par teinte du ruban bleu (avant), du ruban menthe (avant) et du ruban violet (arrière, avec les deux plis).
3. Le S est quasi symétrique par rotation de 180° (recouvrement mesuré 96 %) : le ruban bleu tourné sert **uniquement de gabarit** pour séparer le ruban menthe du pli droit, de teinte voisine. La symétrie n'est pas imposée.
4. Contours sous-pixel → courbes de Bézier (angles vifs des pointes conservés, tangentes bornées pour éviter tout dépassement).
5. Dégradés linéaires dont les couleurs sont relevées dans l'original le long de l'axe de chaque ruban (8 à 12 arrêts).
6. Rubans avant découpés exactement sur la silhouette (aucun liseré).

## Fidélité mesurée (`mesures.json`)
| Mesure | Valeur |
|---|---|
| Similarité structurelle (SSIM) | **0,939** |
| Écart de couleur moyen (ΔE) | **3,0** (≈ à peine perceptible) |
| Pixels avec ΔE > 10 | 6,2 % (essentiellement les bords : le SVG est net, l'original est flou) |

`comparaison-original-vs-svg.png` : original (gauche) / SVG (droite). `apercu-grand-format.png` : rendu en grand sur fonds sombre et clair.

## Limites connues
- Ombrage des plis **simplifié** : l'original a un relief (ombre dans le creux du pli gauche) que des dégradés linéaires ne reproduisent qu'en partie.
- Deux petits crochets aux jonctions rubans/plis, visibles seulement en très grand format.
- Le mot « Stratéo. » n'est pas encore vectorisé : il le sera après validation du symbole.

## Utilisations dérivées
| Fichier | Usage |
|---|---|
| `apps/web/public/favicon.svg`, `favicon-32.png` | Onglet du navigateur (fond bleu nuit, lisible en thème clair et sombre) |
| `apps/web/public/apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Écran d'accueil iOS et installation PWA (`manifest.webmanifest`) |
| `apps/android/.../mipmap-*/ic_launcher.png` | Icône classique (Android 7 et moins) |
| `apps/android/.../mipmap-*/ic_launcher_foreground.png`, `ic_launcher_monochrome.png`, `mipmap-anydpi-v26/ic_launcher.xml` | Icône adaptative et icône thématique (Android 8+, 13+), écran de lancement |

Régénération : `python3 -I scripts/logo/generer_icones.py` (prérequis : `rsvg-convert`). Le symbole est seulement placé à l'échelle sur le bleu nuit de la marque (#041B3D), fond du logo d'origine.

Le mot « Stratéo. » n'est pas vectorisé : le logo horizontal reste le PNG d'origine recadré (`../logo_horizontal_fond_sombre.png`).
