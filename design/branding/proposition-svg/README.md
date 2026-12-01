# Symbole Stratéo — proposition vectorielle (À VALIDER)

> **Statut : proposition soumise au propriétaire. Ne pas utiliser dans les applications, icônes ou rapports avant validation écrite.**
> Le logo original (`../symbole_original_reference.png`) reste la référence d'autorité.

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

## Décision attendue
1. **Si le fichier vectoriel source du logo existe** (AI, SVG, PDF, Figma du graphiste), il doit être préféré : le déposer dans `design/branding/`.
2. Sinon : valider cette proposition, ou indiquer les corrections souhaitées.
