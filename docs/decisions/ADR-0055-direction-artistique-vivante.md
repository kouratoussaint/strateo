# ADR-0055 — Direction artistique vivante : thème sombre par défaut, icônes, illustrations et anneaux de score

- Statut : Acceptée (validée par le propriétaire le 2026-12-03 : « Tout est ok ») — Web complet, Android en parité
- Date : 2026-12-03
- Contexte : le propriétaire juge l'application « trop plate », sans images ni icônes (2026-12-03). Comparée aux planches `design/references/` (direction artistique), l'interface n'avait ni tuiles d'icônes colorées, ni dégradés de marque, ni jauges colorées, ni pastilles des réseaux, ni illustrations d'état vide, ni logos ou avatars des clients. Choix du propriétaire (questionnaire du 2026-12-03) : **thème sombre par défaut** comme les planches, **illustrations originales et bibliothèque gratuite**, **trois écrans d'abord** (accueil, fiche client, résultats d'audit).

## Décision

1. **Thème sombre par défaut** (Web : `DEFAULT_THEME = 'dark'`, `data-theme="dark"` dès le HTML pour éviter un éclair clair). Clair et système restent proposés. Halos de marque (violet, bleu, menthe) derrière le thème sombre ; cartes en relief (`st-raised`), cartes cliquables qui se soulèvent au survol.
2. **Éléments visuels partagés** (`apps/web/src/components/visual`) :
   - `IconTile` : tuile d'icône Lucide en dégradé (violet, menthe, bleu, jaune, rouge, rose), décorative ;
   - `SocialIcon` : pastille de la plateforme, tracés **Simple Icons 16.39.0 (CC0-1.0)** ; LinkedIn, retiré de Simple Icons, est rendu par ses initiales ;
   - `WorkspaceAvatar` : logo du kit de marque, sinon initiales sur un dégradé stable ;
   - `ScoreRing` et `GradientBar` : anneau et barre en dégradé selon le niveau du Score Engine ; N/D jamais affiché comme 0 ; la valeur est toujours écrite ;
   - icône et ton par dimension du référentiel (`audit/dimension-visuals.ts`).
3. **Illustrations originales** en SVG (`illustrations.tsx`) : tableau de bord stylisé, dossier et loupe, bandeau abstrait. Aucune licence tierce, aucun visage, aucun chiffre qui pourrait passer pour une donnée.
4. **Écrans refaits** (Web) :
   - accueil : en-tête en dégradé avec le dernier score publié, ou le portefeuille (nombre de clients et d'audits, moyenne des derniers scores publiés) ; sans audit, illustration et invitation ;
   - accueil, suite : raccourcis en tuiles vers des écrans existants ; conseils et tâches avec icônes ; cartes d'espace avec avatar, réseaux audités et anneau ;
   - fiche client : bandeau, logo ou initiales, secteur et lieu, réseaux déclarés, dernier score et écart avec le score publié précédent (jamais d'écart sans deux scores publiés), sommaire en pastilles, sections avec icônes ;
   - résultats d'audit : avatar avec la pastille du réseau, jauge en dégradé avec halo, dimensions en cartes (icône, barre, couverture), priorités et critères avec l'icône de leur dimension.
5. **Bibliothèque gratuite** : la licence unDraw (vérifiée le 2026-12-03) permet un usage commercial sans attribution. Elle interdit toutefois la redistribution des fichiers et le téléchargement automatisé sans accord. Le dépôt est public : aucune illustration unDraw n'est intégrée sans décision du propriétaire.

6. **Généralisation Web** (après validation) : navigation au dégradé de marque (barre latérale et pastille de la barre inférieure), en-têtes translucides ; titres des pages avec leur tuile d'icône ; états vides illustrés (icône mise en scène, dossier pour les audits) ; cartes clients avec avatar, réseaux audités et anneau ; écrans d'accès et premier accueil avec un panneau de marque (promesse, illustration, trois fonctions réelles).

7. **Parité Android** :
   - sombre par défaut ;
   - mêmes éléments dans `lib/design/visual.dart` (tuiles, pastilles, avatars, anneaux et barres en dégradé, illustrations, en-tête de marque) ;
   - jauge en dégradé avec halo ; barres d'application et de navigation translucides, élément actif sur la couleur de marque ;
   - liens et boutons texte au violet accessible du thème.

   Écrans repris : accueil, fiche client, résultats d'audit, conseils, audits, clients, titres des pages, états vides illustrés et écrans d'accès.

   Dépendance ajoutée : **flutter_svg 2.5.1** (licence MIT, équipe Flutter), pour les tracés des réseaux et les illustrations. Celles-ci sont des fichiers SVG statiques identiques aux dessins du Web, dans `assets/illustrations`.

   Contrainte `xml` élargie de ^7.1.0 à >=7.0.0 <8.0.0 : `vector_graphics_compiler` plafonne `xml` à 7.0.1. Les imports CSV/XLSX, y compris les archives hostiles, restent verts.

8. **Halos limités au haut de l'écran sur Android** : les contenus défilants restent sur un fond uni. Les lignes de liste ne sont pas encadrées de cartes arrondies : la vérification automatique de contraste lisait le fond visible aux coins comme une couleur de texte.

## Conséquences

- La règle « thème clair par défaut » de `CLAUDE.md` est remplacée par « sombre par défaut » (décision du propriétaire).
- Accessibilité conservée : éléments décoratifs masqués aux lecteurs d'écran, valeurs écrites en texte, contraste du texte blanc sur les en-têtes en dégradé ≥ 4,5:1, 42 vérifications Chromium (320 px, zoom 200 et 400 %) vertes.
- Après validation : même traitement pour les autres écrans Web, puis parité Android (Flutter : mêmes tokens, tuiles, pastilles et illustrations).
