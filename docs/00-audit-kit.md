# Audit du kit de conception Stratéo v1.0

Date : 1er décembre 2026 · Périmètre : intégralité de `STRATEO_DEVELOPMENT_KIT.zip` (34 fichiers).
Les fichiers d'origine sont conservés sans modification dans `docs/specifications/`, `frameworks/`, `prompts/` et `design/`.
Règle d'autorité appliquée (README du kit) : **spécifications > tokens.json > logo original > planches**.

## 1. Inventaire

| Élément | Contenu | État |
|---|---|---|
| `docs/01` à `07` | Produit, architecture, données/sécurité, score, UX, déploiement, recette | Lu intégralement |
| `frameworks/reference.json` | 8 dimensions, 80 critères, pondérations générales et 5 plateformes | Validé (voir §3) |
| `frameworks/rules.seed.json` | 18 règles de recommandation | Lu ; à structurer (voir §3.4) |
| `frameworks/sectors.json` | 13 profils sectoriels (12 + général) | Lu ; texte libre seulement |
| `prompts/` | Prompt système + exemple de réponse IA | Lu ; contrat JSON à formaliser |
| `design/tokens.json` | Couleurs, typo, espacements, rayons, tailles, durées | Lu ; complété (voir §2.2) |
| `design/branding/` | Logo original (concept 1), symbole, planche des 4 concepts | Référence matricielle, non vectorielle |
| `design/references/` | 4 planches de direction artistique | Illustratives, contiennent des erreurs |
| `design/audio/` | 8 WAV mono 44,1 kHz (0,085 s à 0,92 s) | Conformes aux durées annoncées |
| `tests/score-fixtures.json` | 4 cas au niveau dimension | Vérifiés par le moteur (voir §3.2) |
| `configuration/.env.example` | Variables d'environnement | Obsolète (voir §4) |

## 2. Incohérences entre planches et spécifications

### 2.1 Identité et logo

| # | Constat | Correction retenue |
|---|---|---|
| L1 | Les planches `interfaces_principales` et `interfaces_complementaires` écrivent « stratéo. » en minuscules. | Le logo de référence (`logo_original_reference.png`) fait foi : **« Stratéo. »**, capitale initiale, point final menthe. |
| L2 | `concepts_originals.png` montre 4 concepts différents. | Seul le **concept 1 (S ruban)** est retenu. Les options 2 à 4 sont exclues. |
| L3 | Le logo n'existe qu'en PNG (749×488 et 186×217). | Reconstruction SVG fidèle à produire en phase 7, **soumise à validation du propriétaire** avant toute livraison. En attendant, le PNG original est utilisé tel quel. Empreintes SHA-256 dans `design/branding/SHA256SUMS.txt`. |

### 2.2 Palette

| # | Constat | Correction retenue |
|---|---|---|
| C1 | `identite.png` indique « Bleu digital #0499F5 ». `tokens.json` indique **#4699F5**. | `tokens.json` fait foi : #4699F5. |
| C2 | `parcours.png` introduit un rose **#FF5FA3** absent des tokens. | Exclu. |
| C3 | Neutres divergents selon les planches (#F5F7FA, #F5F8FF, #E5EBF1, #0B1224). | Tokens : fond clair #F4F6FA, bordure #E2E8F0, fond sombre #081224. |
| C4 | Les planches désignent tantôt le bleu nuit, tantôt le violet comme « principal ». | Rôles sémantiques : **bleu nuit #041B3D = marque/texte**, **violet #6540F5 = action primaire** (boutons, sélection), **menthe #59DFBE = succès/progression**, bleu #4699F5 = information/graphiques. |
| C5 | Contrastes AA insuffisants pour certaines paires officielles (calcul WCAG 2.x) : blanc sur menthe 1,65 ; blanc sur bleu 2,94 ; violet sur surface sombre 2,91 ; erreur sur fond clair 3,88 ; texte secondaire sur fond clair 4,40 ; avertissement sur blanc 1,54. | Couleurs officielles inchangées. Ajout de **variantes « texte accessible »** dérivées (même teinte, luminosité ajustée) utilisées uniquement pour du texte : violet sombre #8B6FF7, bleu texte clair #0C6DDA, erreur texte clair #D5283B / sombre #E05767, secondaire clair #617087, avertissement texte #976500. Menthe, jaune et bleu servent de **fonds avec texte bleu nuit** (≥ 5,8:1). Bordures de champs : #7E90A9 (clair) et #4E669F (sombre), 3:1 minimum. Voir ADR-0004. |

### 2.3 Typographie et iconographie

| # | Constat | Correction retenue |
|---|---|---|
| T1 | `identite.png` propose « Montserrat (ou Poppins) ». | **Inter** (spécifications, tokens, 3 autres planches). Police embarquée localement (licence SIL OFL), jamais chargée depuis un CDN au démarrage (mode hors connexion). |
| T2 | Hiérarchie : H1 32/40 Bold, H2 24/32 Semibold, H3 20/28 Medium, texte 16/24, légende 14/20. | Hauteurs de ligne et graisses des planches ajoutées aux tokens (cohérentes avec les tailles des tokens). |
| T3 | Icônes : Lucide. | Lucide (licence ISC) sur Web ; paquet Flutter compatible Lucide à vérifier en phase 7. |

### 2.4 Navigation et écrans

| # | Constat | Correction retenue |
|---|---|---|
| N1 | Accueil Entreprise (planche) : Accueil, Analyse, Studio, Rapports, Profil. | Spécification : **Accueil, Audits, Conseils, Outils, Profil**. |
| N2 | Accueil SMM (planche) : Accueil, Clients, Audits, Rapports, Profil. | Spécification : **Accueil, Clients, Audits, Conseils, Profil** ; outils et rapports accessibles depuis les modules. |
| N3 | Fonctions futures visibles : Coach IA, Calendrier éditorial, Studio (V3), connexion Apple. | **Masquées en V1** (feature flags). Apple exclu : exige un compte Apple Developer payant ; la spécification ne prévoit que Google « si configuré ». |
| N4 | Statistiques fictives (78/100, +12 pts, 28 audits, « Restaurant Wendpenga »…). | Jamais reproduites. Les états d'accueil afficheront de vraies données ou un **état vide**. |
| N5 | Libellés de niveau : 78 = « Bon niveau », 64 = « Niveau moyen ». | Barème de `04-score.md` : 78 = **Bon**, 64 = **À améliorer** (« Niveau moyen » n'existe pas). |
| N6 | Écran « Nouvel audit » : 3 types (complet, rapide, prospection). | Conservé et aligné sur la spec (complet, profil, visuel, texte, performances, publicité créative, prospection). « Rapide » = audit profil. |
| N7 | Navigation de la fiche client affiche « Studio ». | Remplacé par la navigation SMM de N2. |

### 2.5 Mouvement, sons, haptiques

Cohérent entre `05-ux-design.md`, `design/README.md` et `tokens.json`. Ajouts nécessaires dans les tokens : `tab` 180 et `navigation` 250 existent (`shared` = navigation), `theme` 220 manquant → ajouté. Sons désactivés par défaut, aucune boucle ; Web : lecture uniquement après interaction utilisateur.

## 3. Référentiel de score

### 3.1 Vérifications automatiques (script `scripts/validate-frameworks.mjs`)

- 8 dimensions × 10 critères = **80 critères**, identifiants uniques. ✔
- Somme des poids des dimensions = 100 ; somme des poids des critères = 100 dans chaque dimension. ✔
- Pondérations plateformes (Facebook, Instagram, TikTok, LinkedIn, YouTube) : somme 100 chacune. ✔
- Méthodes : 36 algorithmiques, 29 hybrides, 15 IA. Les 15 critères « IA » restent **N/D en mode Core** (aucune note inventée).
- TikTok et YouTube ont `service = 0` : dimension exclue du calcul pour ces plateformes (règle « exclure dimensions de poids nul »).

### 3.2 Fixtures

Les 4 fixtures du kit sont exprimées au niveau dimension (dimension entièrement évaluée ou absente). Elles sont exactes avec les poids généraux : `only_profile` → couverture 15 % < 40 % donc score non publié ; `missing_engagement` → 80 / 80 %. Elles sont complétées par des fixtures au niveau critère (N/A vs N/D, plateformes, bornes de seuils, arrondis, fiabilité).

### 3.3 Ambiguïtés de la méthode et interprétations retenues (ADR-0005)

| Point | Interprétation |
|---|---|
| Poids de dimension | Poids de la plateforme si elle est connue, sinon poids généraux de `reference.json`. |
| Dimension sans critère évalué | Score de dimension N/D ; exclue de la moyenne globale mais conservée dans le dénominateur de couverture. |
| Aucun critère applicable | Couverture N/D (et non 0), score N/D. |
| Frontière ambiguë à l'affichage | Le niveau est calculé sur la valeur non arrondie ; si l'arrondi entier change de niveau (ex. 79,6), on affiche une décimale (79,6), voire deux, puis troncature. |
| Fiabilité | Moyenne des coefficients par critère pondérée par le poids effectif ; coefficient d'un critère = minimum des preuves indispensables et du coefficient de méthode. OCR borné à [0,60 ; 0,90], IA qualitative à [0,50 ; 0,80]. |
| « Durée comparable » | Écart de durée ≤ 10 % (paramétrable). |

### 3.4 Règles de recommandation

18 règles fournies pour un objectif de 150. Les déclencheurs sont en texte libre (« Biographie absente ») et `priority_inputs` vaut « à contextualiser » : ils ne sont pas exécutables. Phase 8 : conversion en conditions structurées (critère, statut, seuil, preuve requise), entrées de priorité chiffrées (impact, urgence, facilité, accessibilité financière) et tests unitaires par règle.

### 3.5 Secteurs

`sectors.json` décrit les attentes par secteur en texte libre. Pour « ne pas pénaliser un critère non pertinent », il faut des listes de critères **N/A par secteur** (ex. horaires pour un créateur) : à définir en phase 8, puis à calibrer avec le pilote (100 pages, 12 secteurs).

### 3.6 Contrat IA

`response.example.json` utilise `effort: "low"` et `impact: null` alors que la priorité exige des valeurs 0–100. Un schéma JSON strict (`prompts/response.schema.json`, phase 8) imposera : statut, note dans {0, 25, 50, 75, 100} ou null, preuves existantes uniquement, aucun score global.

## 4. Configuration

| Constat | Correction |
|---|---|
| `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase remplace ces clés par les clés **publishable** (`sb_publishable_…`) et **secret** (`sb_secret_…`) et annonce l'abandon des anciennes clés fin 2026. Le nouveau `.env.example` utilise les nouvelles clés. |
| Pas de préfixe pour le client Web | Variables exposées au navigateur préfixées `VITE_` ; seules l'URL et la clé publishable le sont. |
| Pas de variables Cloudflare ni de signature Android | Ajoutées comme **secrets GitHub** (jamais dans le dépôt). |

## 5. Technologies : compatibilité, licences et gratuité (vérifiées le 01/12/2026)

| Service | Conditions gratuites constatées | Conséquence pour Stratéo |
|---|---|---|
| GitHub Actions | Gratuit et sans plafond de minutes pour les dépôts **publics** sur runners standard. | Le dépôt `kouratoussaint/strateo` est public : CI gratuite. Jamais de « larger runners » (payants même en public). |
| Supabase Free | 500 Mo de base par projet, 1 Go de stockage, 5 Go d'egress, 50 000 MAU, **2 projets actifs maximum**, pause après 1 semaine d'inactivité, pas de sauvegarde automatique. | Pas de séparation dev/staging/prod sur 3 projets : **local (CLI Docker) + 1 projet distant**. Sauvegardes via export planifié GitHub Actions (phase 6). L'organisation FASOSOFT a déjà 2 projets Coupon Pro IA (1 actif, 1 en pause) : décision propriétaire requise. |
| E-mails Supabase | Le SMTP intégré n'envoie qu'aux membres de l'équipe du projet, ~2 e-mails/heure. | **SMTP personnalisé obligatoire** pour la bêta (offre gratuite à choisir, ex. Brevo ou Resend). |
| Cloudflare Pages | 500 builds/mois, 20 000 fichiers ; requêtes statiques gratuites et illimitées. Cloudflare recommande désormais Workers pour les nouveaux sites, Pages reste disponible. | Build dans GitHub Actions puis **téléversement direct** (Wrangler) : aucun build Cloudflare consommé. Pages retenu (spécification) ; migration Workers possible plus tard. |
| Gemini API (gratuit) | Contenus utilisés pour améliorer les produits Google, lecture humaine possible ; limites par projet, réinitialisées à minuit (heure du Pacifique). | IA **désactivée par défaut** ; transmission de données client **bloquée par défaut** ; consentement explicite par espace ; mode Core toujours disponible. |
| SheetJS CE | La version npm (0.18.5) n'est plus maintenue et contient deux vulnérabilités (prototype pollution, ReDoS) ; les versions corrigées sont distribuées par cdn.sheetjs.com. | Installation épinglée depuis le CDN officiel (0.20.3+) **ou** remplacement par une bibliothèque MIT ; décision en phase 9, import isolé dans un Web Worker avec limites de taille. |
| Flutter | 3.50.1 stable / Dart 3.14 (20/11/2026). | Version épinglée en CI. Android 8 (API 26) minimum. |
| Firebase Cloud Messaging | Gratuit, facultatif. | Hors MVP initial ; notifications locales d'abord. |

## 6. Éléments manquants complétés (sans dénaturer le projet)

1. Rôles sémantiques et variantes accessibles de la palette (§2.2).
2. Interprétations formalisées du calcul de score (§3.3).
3. Structure des règles et listes N/A sectorielles (phase 8).
4. Schémas JSON des référentiels et validation en CI.
5. Stratégie d'environnements compatible avec 2 projets gratuits (§5).
6. Contrat de réponse IA strict (phase 8).

## 7. Décisions requises du propriétaire

Voir `SUIVI.md`, section « En attente du propriétaire ».
