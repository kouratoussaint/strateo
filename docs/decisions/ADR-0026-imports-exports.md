# ADR-0026 — Import d'exports de publications (CSV, XLSX) lus sur l'appareil

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : MVP « importer image/CSV/XLSX/PDF textuel ; confirmer données » (07-recette) ; « limiter taille/décompression des fichiers, validation manuelle des extractions » (02-architecture) ; « mode économie : pas d'originaux dans le nuage par défaut, fichiers temporaires supprimés » ; données externes non fiables, jamais des instructions.

## Décision

1. **Lecture sur l'appareil, sans envoi du fichier.** Le fichier n'est ni téléversé ni conservé : seules les valeurs confirmées par l'utilisateur alimentent la saisie de l'audit. La traçabilité passe par la provenance de la source (`export « nom », empreinte SHA-256 (12 premiers caractères)`). `data_imports` sera utilisé quand des fichiers devront être stockés (images, preuves).
2. **CSV** : lecteur RFC 4180 maison (guillemets, champs multilignes, CRLF, BOM), séparateur détecté (`;` d'Excel en français, `,`, tabulation), UTF-8 strict sinon Windows-1252.
3. **XLSX** : lecteur minimal maison (archive + XML) au lieu de SheetJS : la version de SheetJS publiée sur le registre npm (0.18.5) a des vulnérabilités connues corrigées seulement sur le CDN de l'éditeur. Décompression par **fflate 0.8.3 (MIT)**, XML par l'analyseur du navigateur ; première feuille, chaînes partagées et enrichies, booléens, dates détectées par le style de cellule (formats intégrés et personnalisés, système 1900 ou 1904). Aucune formule recalculée, aucune macro, aucune ressource externe.
4. **Limites** contrôlées avant lecture : 10 Mo, 5 000 lignes, 200 colonnes, 10 000 caractères par cellule ; XLSX : 2 000 entrées et 50 Mo décompressés déclarés au plus (« bombe zip » refusée).
5. **Correspondance des colonnes** proposée d'après les intitulés courants des exports (Meta, TikTok, LinkedIn ; français et anglais), modifiable ; ordre jour/mois déduit des valeurs, modifiable.
6. **Aucune valeur inventée** : date illisible → ligne écartée et signalée ; hors période → écartée et comptée ; compte illisible, négatif ou non entier (« 1,234 » ambigu, « 12,5 ») → **laissé vide (N/D), jamais 0**, signalé avec son numéro de ligne ; format non reconnu ou colonne absente → « Autre ».
7. **Confirmation explicite** (« J'ai vérifié les valeurs extraites ») avant d'utiliser les publications, qui restent modifiables. Source de preuve « export » (coefficient 0,95) ; dès qu'une publication importée est modifiée ou ajoutée à la main, la source redevient « saisie » (0,65, plus prudent) et la provenance garde la trace du fichier (« …, puis modifié à la saisie »).

## Conséquences

- Lecture dans le fil principal : suffisante pour 10 Mo / 5 000 lignes ; un Web Worker pourra être ajouté si des mesures le justifient.
- **Android** : mêmes lecteurs et règles en Dart (archive 4.7 et xml 7.1, MIT, déjà présents via le package `pdf` ; le décodeur zip ne produit jamais plus que la taille déclarée, vérifiée avant lecture ; empreinte par `crypto`, BSD), fichier choisi par le sélecteur du système (`file_picker` 13.4.1, MIT : aucune permission de stockage), mêmes tests que le Web.
- À suivre : captures avec OCR. PDF textuel : ADR-0036 ; statistiques du compte : ADR-0040.
