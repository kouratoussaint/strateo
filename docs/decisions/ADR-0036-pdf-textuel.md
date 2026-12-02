# ADR-0036 — PDF textuel lu sur l'appareil : lecteur minimal maison, à parité Web et Android

- Statut : Acceptée (lecteur et saisie de l'audit, Web et Android)
- Date : 2026-12-02
- Contexte : critère d'acceptation « importer image/CSV/XLSX/PDF textuel ; confirmer données » (07-recette) ; 02-architecture : « PDF scanné : OCR local si disponible, sinon demander captures/texte. Limiter taille/décompression des fichiers, traiter hors UI, validation manuelle des extractions » ; ADR-0026 (« À suivre : PDF textuel ») ; données externes non fiables, jamais des instructions ; offres gratuites et licences vérifiées.

## Options étudiées

| Option | Web | Android | Écartée parce que |
| --- | --- | --- | --- |
| pdf.js (`pdfjs-dist`, Apache-2.0) | robuste | aucun équivalent | ~1 Mo de plus et un worker ; deux lecteurs différents, donc deux comportements |
| `pdfrx` (MIT, PDFium BSD) | — | robuste | plusieurs Mo de bibliothèques natives par architecture (objectif APK < 50 Mo) |
| `syncfusion_flutter_pdf` | — | complet | licence commerciale ou « communautaire » sous conditions : pas une offre libre |
| Lecteur minimal maison | ✓ | ✓ | retenu : mêmes règles et mêmes jeux d'essai des deux côtés, aucune dépendance nouvelle |

## Décision

1. **Lecteur minimal maison en TypeScript et en Dart, à parité stricte** (`apps/web/src/imports/pdf.ts`, `apps/android/lib/imports/pdf.dart`), comme les lecteurs CSV/XLSX (ADR-0026). Décompression par **fflate** (déjà présent, MIT) côté Web et par la bibliothèque zlib de Dart (`dart:io`) côté Android : **aucune dépendance ajoutée**.
2. **Périmètre lu** : objets (y compris flux d'objets PDF 1.5 et mises à jour incrémentales, la dernière définition l'emportant), arbre des pages (ressources héritées ; pages retrouvées dans le fichier si l'arbre est cassé), flux de contenu Flate, ASCIIHex et ASCII85, formulaires (XObject) imbriqués sur 4 niveaux sans boucle, images en ligne sautées. Polices simples (WinAnsi, MacRoman, Standard, Differences avec noms de glyphes courants, uniXXXX, ligatures) et composites (Identity-H, CMap intégrée), **table ToUnicode prioritaire**. Retours à la ligne et paragraphes déduits des positions (matrices de texte et de transformation), espaces déduits des écarts et du crénage.
3. **Rien n'est exécuté ni suivi** : JavaScript, actions, liens, formulaires interactifs, pièces jointes et ressources externes sont ignorés. Le fichier n'est ni envoyé ni conservé.
4. **Limites** : 10 Mo, 200 pages, 100 000 objets, 20 Mo décompressés par flux et 60 Mo au total (« bombes » de compression refusées au fil de la décompression), 200 000 caractères (au-delà, texte tronqué et signalé), 64 niveaux d'imbrication.
5. **Erreurs explicites, en français** : pas un PDF ; PDF protégé (chiffré, y compris sans mot de passe d'ouverture : enregistrer une copie sans protection ou saisir le texte) ; **aucun texte** (document scanné : utiliser des captures ou saisir le texte, l'OCR restant à suivre) ; **texte non décodable** (police sans correspondance de caractères) ; trop de pages ; trop volumineux ; illisible. Une lecture partielle est signalée (« une partie du texte n'a pas pu être lue ») ; quelques glyphes sans correspondance (2 % des codes, 3 au moins, souvent des espaces omis des tables) ne la déclenchent pas.
6. **Utilisation dans l'audit** (types complet, profil, textes et prospect) : section « Textes d'un PDF » ; paragraphes présentés pour **vérification et correction**, l'utilisateur choisit pour chacun « bio du profil » ou « légende d'une publication » (avec sa **date de publication**, facultative) ; confirmation explicite (« J'ai vérifié les textes retenus »). Les légendes deviennent des publications au format « Autre », mesures N/D ; la bio remplace celle du profil. Source de preuve « saisie » (0,65) puisque le texte a pu être corrigé et que rien ne garantit qu'il soit publié tel quel (un profil relevé par capture repasse en saisie) ; provenance « bio tirée du PDF « nom », empreinte SHA-256 (12 caractères) » ou « légendes tirées du PDF … », ajoutée à celle d'un export déjà importé. Lecture hors du fil d'interface sur Android (isolat).
7. **Publications sans date signalées** : le moteur n'analyse que les publications datées dans la période (ADR-0010) ; la vérification indique « N sans date, non analysée(s) : ajoutez la date de publication » au lieu de les ignorer en silence (saisie manuelle comprise).

## Conséquences

- Jeux d'essai communs (`tests/fixtures/imports/pdf`, générés par `scripts/pdf/generer_fixtures_lecture.py`, bibliothèque standard Python seulement) : encodages et Differences, police composite avec ToUnicode (bfchar, bfrange, tableau, ligature, paire de substitution), flux d'objets et table en flux, formulaire mis à l'échelle et récursif, filtres enchaînés, image en ligne contenant « EI », fichier endommagé (sans table ni catalogue, longueur fausse, mise à jour incrémentale), protégé, scanné, non décodable, pas un PDF, bombe de 21 Mo, texte tronqué. Les tests TypeScript et Dart comparent leur sortie au même `expected.json`.
- Tests supplémentaires : PDF produits par pdf-lib (police standard, police intégrée en sous-ensemble, flux d'objets) et par le package `pdf` de Dart.
- Limites connues, documentées : ordre de lecture = ordre du flux (colonnes et tableaux peuvent s'entremêler) ; polices standard sans largeurs : espaces entre segments d'une même ligne estimés ; filtres LZW et prédicteurs, écriture verticale, polices Type3 sans table ToUnicode non pris en charge. L'utilisateur vérifie et corrige toujours le texte extrait.
- Tests de la saisie (Web) : bio et légendes versées avec leur provenance, source « saisie », légende datée analysée (SEO_004), publication sans date signalée, export complété par un PDF ; parcours complet (fichier refusé, choix, date, correction, vérification, accessibilité, enregistrement).
- Android à parité : PDF choisi par le sélecteur du système et lu dans un isolat ; mêmes choix, libellés, provenances et règles ; date contrôlée à la saisie (format et période). La carte garde son état quand elle sort de l'écran (liste paresseuse) ; même correctif pour l'import CSV/XLSX. Tests Android : conversion et notation identiques au Web, parcours complet (fichier refusé, choix, date hors période signalée, correction, vérification, enregistrement avec les provenances).
- Suites : OCR des captures (ADR-0044) et des PDF scannés (ADR-0047).
