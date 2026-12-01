# ADR-0015 — Laboratoire des moteurs (outil interne Web)

**Statut** : Acceptée · 2026-12-01

## Contexte
Les moteurs du Core (score, statistiques, éditorial, visuel, recommandations) sont terminés et testés, mais le pipeline d'audit et les écrans (phases 8 à 10) ne sont pas encore là : le propriétaire ne peut les essayer qu'à travers les tests automatisés. Il a demandé un « laboratoire » pour les essayer sur ses propres données, sans exposer aux clients une fonction inachevée (règle « fonctions futures masquées »).

## Décision
1. **Page Web interne** `#/laboratoire` (`apps/web/src/pages/laboratoire/`), cinq onglets : Texte (editorial-engine : légendes, biographie, mots-clés), Image (visual-engine : images décodées dans le navigateur, couleurs de marque), Statistiques (analytics-engine : compte et liste de publications collée, une par ligne), Score (score-engine : critères notés à la main, source des preuves au choix, poids de la plateforme), Recommandations (recommendation-engine : 70 faits saisis ou repris, critères de l'onglet Score, plateforme et secteur). Composants du Design System, accessibilité vérifiée par axe-core.
2. **Absente des builds de production** : incluse seulement en développement (`import.meta.env.DEV`) ou si `VITE_LABORATOIRE=1` au build. La condition est écrite dans `App.tsx` pour que Vite la remplace par une constante : sans le drapeau, ni la page ni les moteurs qu'elle importe ne sont produits (vérifié sur `dist/`). Quand l'administration existera (phase 9), le laboratoire pourra passer derrière le rôle administrateur.
3. **Aucun envoi, aucun enregistrement** : tout est calculé dans le navigateur ; les images ne quittent pas l'appareil (`createImageBitmap` puis `getImageData`, orientation EXIF appliquée).
4. **Aucune valeur inventée** : un champ vide est N/D ; une ligne de publication illisible est signalée avec son numéro et bloque le calcul au lieu d'être ignorée ; l'arrondi (2 décimales) n'a lieu qu'à l'affichage.
5. **Faits repris des mesures (provisoire)** : seuls les faits dont la définition du catalogue correspond exactement à une mesure sont proposés — parts des légendes (appel à l'action, question, doublon, hashtag, prix, signal de confiance, lieu, capitales > 50 %, phrase de plus de 25 mots), hashtags par légende, couverture des mots-clés, biographie (mots, appel à l'action, mots-clés), images (écrêtage > 20 %, proximité des couleurs de marque), rythme d'une liste complète et croissance de l'audience. Ils sont repris sur demande, avec leur valeur exacte. Le pipeline d'audit (phase 8) sera la référence de ces correspondances, avec la parité Dart ; ce code n'en est pas une seconde implémentation.
6. **Preuves fictives traçables** : chaque fait et chaque critère porte un identifiant de preuve `labo:…`, pour que les règles qui exigent une preuve se comportent comme en production.

## Conséquences
- Le propriétaire peut vérifier le comportement des moteurs (N/D, seuils de couverture, règles déclenchées et leur justification) avant les écrans définitifs.
- Un aperçu autonome peut être produit avec `VITE_LABORATOIRE=1` ; il ne doit pas être déployé comme application publique.
- Le laboratoire n'a pas d'équivalent Android : c'est un outil de mise au point, pas une fonctionnalité du produit.
