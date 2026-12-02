# ADR-0033 — Kit de marque : logos du client et du préparateur dans la base, réduits sur l'appareil

- Statut : Acceptée (données, Web et Android)
- Date : 2026-12-02
- Contexte : 01-produit (« Clients : … brand kit » ; « Rapports : PDF, logo client et SMM ») et 05-ux-design (« personnalisation client/SMM simple V1 ; marque blanche V4 »). Le schéma prévoit `brand_kits` (palette, polices, notes, `logo_asset_id` → `media_assets` → fichier du Storage). Or aucun traitement serveur ne purge encore le Storage : un logo déposé dans le Storage survivrait à la suppression de l'espace ou du compte, contrairement à ce que promet ADR-0027. Le logo du préparateur (SMM, agence, consultant) n'a pas d'espace de rattachement : un chemin du Storage préfixé par l'identifiant du compte pourrait entrer en collision avec un identifiant d'espace choisi par un autre utilisateur (`setup_workspace` accepte l'identifiant fourni par l'appareil).

## Options étudiées

1. **Storage** (`media_assets` + fichier) : conforme au schéma initial, mais fichiers orphelins tant que la purge serveur n'existe pas ; second compartiment nécessaire pour le préparateur.
2. **Base de données, image réduite** : le logo est une petite image, lue rarement (kit de marque, rapport) ; il disparaît avec l'espace ou le compte (suppression en cascade, sans traitement supplémentaire) et se lit hors connexion comme les autres données (ADR-0031).

Choix : **option 2** pour les logos. `media_assets` et le Storage restent prévus pour les fichiers lourds (imports, preuves), une fois la purge serveur en place.

## Décision

1. **Format** : l'appareil décode l'image choisie (PNG, JPEG ou WebP), la réduit à **400 px au plus** de côté (jamais agrandie), la **réencode en PNG** (métadonnées supprimées, dont la position GPS éventuelle des photos) et refuse le résultat au-delà de **200 Ko**. Stocké en base64 avec son empreinte SHA-256.
2. **Contrôle serveur** (`private.is_logo_png`) : signature PNG, alphabet base64, 273 068 caractères au plus ; logo et empreinte présents ensemble.
3. **Logo du client** : colonnes `brand_kits.logo_png` et `logo_sha256` ; modifiable par le propriétaire et le manager de l'espace (RLS existante), lisible par ses membres ; supprimé avec l'espace.
4. **Logo du préparateur** : table `profile_logos` (une ligne par compte), visible et modifiable par son seul titulaire (RLS), version incrémentée, supprimée avec le compte.
5. **Migration additive** `20261202150000_kit_de_marque.sql` : aucune donnée existante modifiée.

## Conséquences

- Tests pgTAP (15) : logo enregistré et relu, JPEG refusé, logo trop lourd refusé, logo sans empreinte refusé, retrait ; logo du préparateur enregistré, remplacé (version 2), refusé au nom d'un autre compte, invisible et non modifiable par un autre compte, refusé à l'anonyme, supprimé avec le compte.
- Coût en base (offre gratuite, 500 Mo) : 270 Ko au plus par logo, bien moins en pratique pour un logo ; à suivre dans les quotas (administration).
- Web : section « Kit de marque » de la fiche d'espace (logo, jusqu'à 8 couleurs, 6 polices, notes ; lecture seule pour les espaces archivés et les rôles sans gestion), « Logo de vos rapports » dans le profil, réduction par le canevas du navigateur (format reconnu par la signature du fichier, jamais par son nom), rapport PDF : logo du préparateur à droite de l'en-tête, logo du client au-dessus du titre (logo illisible ignoré), export des données complété, copie hors connexion du kit et du logo (ADR-0031). Page de profil chargée à la demande (paquet initial inchangé à 1,4 Ko près).
- Android (parité) : réduction par la bibliothèque **image 4.13.1 (MIT, déjà présente par pdf, déclarée)** dans un isolat (orientation EXIF appliquée, puis image reconstruite sans EXIF, profil ICC ni textes), même section « Kit de marque » (couleur saisie en hexadécimal), logo du profil, rapport PDF (mêmes emplacements, logo illisible ignoré), export et copie hors connexion (ADR-0031) ; 10 tests (dont une photo avec position GPS réduite à 400 × 200 px sans métadonnées, dépôt sur client HTTP simulé).
