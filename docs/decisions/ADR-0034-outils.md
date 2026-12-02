# ADR-0034 — Outils : analyses sur l'appareil avec les moteurs des audits, sans enregistrement

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : 01-produit (« Outils : visuel, texte, palette, calculateur ») et 05-ux-design (entreprise : « Accueil, Audits, Conseils, Outils, Profil » ; SMM : « outils et rapports accessibles depuis les modules » ; « pas de fonctionnalités futures visibles »). Les moteurs éditorial, visuel et de statistiques existent en TypeScript et en Dart à parité (ADR-0007, 0010 à 0012) et servent déjà aux audits et au laboratoire interne (ADR-0015, absent des builds de production).

## Décision

1. **Page « Outils »** (`/outils`, chargée à la demande), quatre onglets accessibles :
   - **Texte** : signaux du moteur éditorial sur une légende, une bio ou une description (appels à l'action, contacts, hashtags, mentions, liens, prix, horaires, paiement et livraison, localisation, mots-clés de l'activité et leur part trouvée) — **sans note ni jugement** ;
   - **Visuel** : mesures du moteur visuel sur une image lue sur l'appareil (dimensions, orientation, formats recommandés des plateformes atteints ou non, luminance, contraste, écrêtage, netteté, transparence, palette dominante, part proche des couleurs de marque d'un espace) — **sans jugement esthétique** ;
   - **Palette** : rapport de contraste WCAG entre un texte et un fond (seuils AA et AAA, texte courant et grand texte) et contrastes de toutes les paires de couleurs du kit de marque d'un espace (ADR-0033) ;
   - **Calculateur** : taux d'engagement (portée, abonnés), croissance de l'audience et évolution des interactions, **par les fonctions du moteur de statistiques** (mêmes formules et définitions que les audits) ; champ vide ou dénominateur nul → **N/D avec sa raison, jamais 0** ; arrondi à l'affichage seulement.
2. **Rien n'est envoyé ni enregistré** : textes et images restent sur l'appareil ; seules les couleurs d'un kit de marque déjà enregistré sont relues.
3. **Accès** : entrée « Outils » dans la navigation en mode entreprise ou créateur ; en mode SMM ou agence, lien depuis l'accueil (la navigation garde « Clients »).
4. **Composants partagés** : onglets et grille de mesures déplacés du laboratoire vers `src/components/` ; le laboratoire reste absent des builds de production (contrôle CI inchangé).

## Conséquences

- Tests : accès selon le mode, texte (signaux et part de mots-clés), visuel (décodage simulé, formats, couleurs de marque, image illisible), palette (valeur du moteur, seuils, saisie invalide, paires d'un kit), calculateur (N/D et raison, dénominateur nul, espaces de milliers, saisie invalide), accessibilité (axe).
- Android (parité) : mêmes quatre outils avec les moteurs Dart (`strateo_editorial_engine` et `strateo_visual_engine` ajoutés en dépendances de chemin), image décodée par la bibliothèque image dans un isolat (orientation appliquée, mêmes limites de taille), même accès selon le mode ; 7 tests.
