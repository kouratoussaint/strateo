# Suivi de l'avancement — Stratéo

Mis à jour à chaque PR. Légende : ✅ terminé et testé en CI · 🟡 en cours · ⏳ à faire · ⛔ bloqué (intervention du propriétaire).

## Tableau de bord

| # | Phase | État | Commentaire |
|---|---|---|---|
| 1 | Audit du dossier | ✅ | `docs/00-audit-kit.md`, 8 ADR |
| 2 | Initialisation du dépôt | ✅ | Monorepo, documentation, ressources du kit |
| 3 | Environnement technique | ✅ | Node 22, pnpm 10, TypeScript 6.0, Flutter 3.50.1 / Dart 3.14 |
| 4 | Architecture | ✅ | `apps/web`, `apps/android` (`com.strateo.app`, API 26+), `packages/score-engine/{ts,dart}` |
| 5 | Workflows GitHub Actions | 🟡 | 6 workflows de CI + 3 déploiements manuels préparés (`database-deploy`, `web-deploy`, `android-release`) ; `release` et sauvegarde planifiée à venir |
| 6 | Base de données | ✅ | Schéma V1, RLS, stockage, 115 tests pgTAP (ADR-0009, ADR-0013) ; **projet distant en service** (`tyqkdufxzhvjuvlsfssc`) |
| 7 | Design System | ✅ | Web et Android (composants miroirs, galeries, contrastes mesurés, goldens) ; **symbole vectoriel validé** (`design/branding/vectoriel/`), icônes Android adaptatives et thématiques, favicon, icônes PWA |
| 8 | Moteur Stratéo Core | ✅ | Critères de fin atteints (parité Dart/TS, 164 règles testées, mode dégradé sans IA). Six moteurs TS + Dart à parité : score, statistiques, éditorial, visuel, recommandations (164 règles), **audit Core** (faits, notation de 46 critères sans IA, périmètres, pipeline) ; **passerelle IA** prête et désactivée (contrat strict, consentement, quotas, cache) |
| 9 | Modules fonctionnels | 🟡 | **Authentification complète Web et Android** (ADR-0017, ADR-0018) ; projet distant configuré (règles du mot de passe, URL de redirection) ; **premier accueil Web et Android** (ADR-0019) ; **portefeuille de clients et fiche d'espace (Web et Android)** (ADR-0020) ; **audit Core de bout en bout (Web et Android)** : saisie, analyse sur l'appareil, enregistrement atomique, résultats (ADR-0021, ADR-0022) ; **plan d'action 30 jours (Web et Android)** (ADR-0023) ; **rapport PDF (Web et Android)** (ADR-0024) ; **historique (Web et Android)** : comparaison compatible et suppression (ADR-0025) ; **import d'exports CSV/XLSX (Web et Android)** (ADR-0026) ; **vos données (Web et Android)** : export, suppression d'un espace et du compte (ADR-0027) ; **préférences de confort (Web et Android)** : animations, sons, vibrations (ADR-0028) ; **hors connexion (Web et Android)** : audits mis en attente et envoyés sans doublon (ADR-0029) ; **application Web chargeable sans réseau** (service worker, ADR-0030) ; **données déjà consultées relues sans réseau (Web et Android)** et session gardée hors connexion (ADR-0031) ; **plans d'action hors connexion (Web et Android)** avec conflits explicites par version (ADR-0032) ; **kit de marque (Web et Android)** : logo du client, couleurs, polices, notes, logo du préparateur, logos dans le rapport PDF (ADR-0033) ; **outils (Web et Android)** : texte, visuel, palette, calculateur (ADR-0034) ; **visuels publiés et kit de marque dans l'audit (Web et Android)**, type Visuel (ADR-0035) ; **lecteur de PDF textuel (Web et Android)**, sur l'appareil, à parité, et **textes d'un PDF dans la saisie de l'audit (Web et Android)** : bio et légendes vérifiées (ADR-0036). Autres modules à suivre. |
| 10–15 | Interfaces, motion, recette, APK, Web, versions | ⏳ | Voir PLAN.md |

## Ce qui fonctionne et est testé

- **Référentiel** : validation par schémas JSON + contrôles sémantiques (8 dimensions, 80 critères, sommes des poids, 5 plateformes, 18 règles, 13 secteurs) ; test négatif vérifié.
- **Stratéo Score** (`packages/score-engine`) : scores de dimension et global, couverture au niveau critère (N/A exclu, N/D conservé), seuils de publication 40 % / partiel 80 %, niveaux sur valeur non arrondie, fiabilité indicative, validation stricte des entrées, comparaison d'audits recalculée sur l'intersection, formatage français.
  - TypeScript : 54 tests (fixtures du kit, 22 cas critère calculés à la main, 13 cas d'affichage, 8 comparaisons, propriétés sur 500 cas aléatoires). Tests de mutation : les fixtures détectent les formules erronées.
  - Dart : 50 tests dont **parité stricte bit à bit sur 200 cas** générés par le moteur TS.
- **Statistiques** (`packages/analytics-engine`, ADR-0010) : fréquence, semaines actives, plus long silence, variation des intervalles, diversité des formats, interactions (total, moyenne, par format), taux par portée et par abonnés, croissance ; N/D motivé (jamais 0), échantillon ≠ liste complète, portées jamais additionnées, calendrier en arithmétique entière.
  - TypeScript : 53 tests (10 scénarios et 10 rejets calculés par un oracle Python indépendant, propriétés sur 500 scénarios). Dart : 50 tests dont parité sur 240 cas générés par le moteur TS.
- **Éditorial** (`packages/editorial-engine`, ADR-0011) : comptages, hashtags, mentions, liens, e-mails, téléphones (dates exclues), prix FCFA, remises, horaires, 9 catégories d'appels à l'action, signaux de confiance, paiement/livraison, localisation, mots-clés (casse, accents, pluriel), doublons ; lexique unique de 209 expressions généré pour Dart et TS.
  - TypeScript : 28 tests (16 cas et 4 rejets établis à la main, propriétés sur 500 textes, non-dégénérescence). Dart : 25 tests dont parité sur 280 cas.
- **Visuel** (`packages/visual-engine`, ADR-0012) : dimensions et correspondance avec 20 formats recommandés sourcés, luminance, contraste global, écrêtage, netteté (variance du laplacien), colorimétrie, palette dominante (coupe médiane), proximité des couleurs de marque (CIEDE2000), contraste WCAG d'une zone de texte (Otsu) ; aucune appréciation esthétique.
  - TypeScript : 34 tests (9 images, 66 paires de couleurs et 8 formats calculés par un oracle numpy/scikit-image, 7 paires publiées CIEDE2000, propriétés sur 300 images, 12 Mpx < 3 s). Dart : 32 tests dont parité sur 230 cas.
- **Recommandations** (`packages/recommendation-engine`, ADR-0013) : 164 règles structurées (les 80 critères couverts, 18 règles du kit reprises), 70 faits typés, conditions exécutables, base affichée (constat, objectif, tendance, norme, convention à calibrer…), preuve exigée, priorité de la spécification, dérogations confidentialité/erreur grave, filtres plateforme/secteur/N/A, justification de chaque conseil ; migration de données générée.
  - TypeScript : 184 tests dont **chaque règle testée** (déclenchée, non déclenchée, écartée sans preuve) et 3 scénarios établis à la main. Dart : 15 tests dont parité sur 353 cas. pgTAP : 9 assertions (≥ 150 règles, contraintes).
- **Identité** : symbole vectoriel validé ; icônes générées (`scripts/logo/generer_icones.py`) pour Android (classique, adaptative, monochrome, écran de lancement) et le Web (favicon SVG/PNG, Apple, PWA 192/512/masquable, manifeste) ; 4 tests Web (tailles, déclarations).
- **Audit Core** (`packages/audit-engine`, ADR-0014) : chaîne complète sans IA — faits mesurés avec preuves (profil, publications, légendes, compte, visuels, contexte, saisies), notation par paliers de 46 critères (`frameworks/core-scoring.json`), évaluations humaines pour les critères hybrides/IA, périmètre par type d'audit (hors périmètre = N/A), Stratéo Score, recommandations, pipeline identique à la base (test croisé avec la migration SQL).
  - TypeScript : 15 tests dont un audit complet calculé à la main (51 faits, 28 notes) et 300 audits aléatoires. Dart : 5 tests dont parité sur 60 audits complets.
- **Passerelle IA** (`supabase/functions/ai-gateway`, `_shared/ai`, ADR-0016) : contrat de réponse strict (`prompts/response.schema.json`, aucun score global), données importées encodées comme données, minimisation (téléphones, e-mails, paramètres d'URL), appartenance, interrupteurs, consentements (dont réutilisation des données), cache par empreinte, quotas atomiques, nouvelles tentatives bornées sans bascule payante, mode Core en repli. **Désactivée par défaut, non déployée.**
  - 58 tests Node (16 réponses de référence, concordance validateur/schéma, injection, 13 scénarios de passerelle) ; vérification Deno des types et analyse statique en CI.
- **Authentification Web** (ADR-0017) : inscription (règles du mot de passe affichées, conditions), confirmation par lien PKCE à usage unique, connexion (renvoi de l'e-mail de confirmation), mot de passe oublié et réinitialisation, réponses neutres (pas d'énumération des comptes), garde des pages connectées sans redirection ouverte, déconnexion locale avec vidage du cache, configuration publique vérifiée (clé secrète refusée, absente du build), page de confidentialité factuelle ; coque (en-tête, barre latérale, barre inférieure mobile, seuls les modules livrés), accueil et profil (nom affiché, thème).
  - 100 tests Web de plus : parcours complets avec doubles en mémoire et mode strict, traduction des erreurs Supabase, politique de mot de passe, configuration, axe-core sur chaque écran.
- **Hors connexion (Web et Android)** (ADR-0029) : bandeau hors connexion ; audit enregistré sur l'appareil (IndexedDB) quand le réseau manque ou se perd pendant l'envoi, listé « En attente d'envoi » dans la fiche de l'espace, envoyé automatiquement (démarrage, retour du réseau, toutes les 60 s) par les mêmes appels idempotents, sans doublon ; refus du serveur affiché avec « Réessayer » ou « Abandonner » ; requêtes en mode hors connexion d'abord.
  - 8 tests Web et 5 tests Android (file en mémoire, IndexedDB ou fichier, ordre, comptes séparés, envoi, arrêt hors réseau, erreur passagère, refus, parcours hors connexion → retour du réseau, réseau perdu pendant l'envoi, réessai, abandon). Android : fichier privé de l'application (écriture atomique), état du réseau par `connectivity_plus`, synchronisation aussi au retour au premier plan.
- **Application Web sans réseau** (ADR-0030) : service worker généré au build sans dépendance (extension Vite du dépôt) ; application préchargée (~0,5 Mo compressés), rapport PDF et alphabets non latins mis en cache à la première utilisation, sons jamais téléchargés par le worker ; API Supabase jamais interceptée ; anciennes versions supprimées, pas d'activation forcée ; en-têtes Cloudflare Pages. Vérifié dans Chrome (page servie hors connexion) et par un contrôle du build en CI.
  - 5 tests (listes, version, installation, activation, réseau d'abord, cache d'abord, mise en cache à la demande, API et écritures non interceptées).
- **Données hors connexion (Web et Android)** (ADR-0031) : copie des lectures réussies (profil, secteurs, espaces, fiche, audits, plans) dans IndexedDB (TanStack Query persist + idb-keyval), 7 jours au plus, ignorée si la forme des données change (empreinte de `src/data` au build), supprimée à la déconnexion ; écrans gardant les données quand une nouvelle lecture échoue ; session conservée hors connexion après l'expiration du jeton d'accès (compte relu sur l'appareil seulement sur erreur réseau).
  - 8 tests (règles, IndexedDB, rechargement sans réseau, déconnexion, forme des données, durée ; passerelle : erreur réseau ou refus, lecture de session, événement initial).
  - Android : lecture réseau d'abord avec copie en repli dans les dépôts Supabase (réponse brute + forme de la requête), fichier privé `read_cache.json` (7 jours, 200 copies, supprimé à la déconnexion), copie relue sans requête quand l'appareil est hors ligne ; 7 tests (dont dépôts réels sur client HTTP simulé).
- **Plans d'action hors connexion (Web et Android)** (ADR-0032) : création du plan et changements d'état des tâches mis en attente (un seul par tâche, annulé si l'on revient à l'état du serveur), envoyés dans l'ordre ; changement d'état conditionné par la version (en ligne comme hors connexion) : conflit signalé avec « Appliquer mon choix » ou « Garder l'état actuel », jamais d'écrasement silencieux ; refus avec « Réessayer » ou « Abandonner ».
  - 9 tests Web (dépôt, 6 parcours) et 7 assertions pgTAP (version incrémentée, version périmée ou autre utilisateur sans effet).
  - Android : même comportement (requête conditionnée par la version, `plan.create` et `task.status` dans la file, décisions affichées) ; 7 tests (6 parcours, dépôt sur client HTTP simulé).
- **Kit de marque (Web et Android)** (ADR-0033) : logos du client et du préparateur réduits sur l'appareil (PNG 400 px, 200 Ko, métadonnées supprimées) et enregistrés en base (supprimés avec l'espace ou le compte) ; couleurs, polices, notes ; logos dans le rapport PDF ; export et copie hors connexion complétés. Migration `20261202150000_kit_de_marque` en production.
  - 14 tests Web (préparation du logo, dépôt, parcours fiche et profil, rapport avec logos, export) et 15 assertions pgTAP.
  - Android : réduction dans un isolat (bibliothèque image, MIT), mêmes écrans, rapport, export et copie hors connexion ; 10 tests.
- **Outils (Web et Android)** (ADR-0034) : page « Outils » (entrée de navigation en mode entreprise, lien depuis l'accueil en mode SMM) : texte (signaux éditoriaux sans note), visuel (mesures sans jugement esthétique, formats des plateformes, couleurs de marque d'un espace), palette (contraste WCAG, paires d'un kit), calculateur (formules du moteur de statistiques, N/D jamais 0) ; rien n'est envoyé ni enregistré.
  - 6 tests (accès selon le mode, quatre outils, accessibilité).
  - Android : mêmes outils avec les moteurs Dart, image décodée dans un isolat ; 7 tests.
- **Visuels dans l'audit (Web et Android)** (ADR-0035) : type d'audit « Visuel » ; visuels publiés (20 au plus) analysés sur l'appareil avec les couleurs du kit de marque, jamais envoyés ni conservés (nom, empreinte, mesures) ; kit de marque (couleurs, polices renseignées) transmis au moteur ; critères VISUAL_001, 003, 009 notés.
- **PDF textuel (Web et Android)** (ADR-0036) : lecteur minimal maison sans dépendance nouvelle (objets, flux d'objets, arbre des pages, Flate/ASCIIHex/ASCII85, formulaires, polices simples et composites avec ToUnicode) ; rien n'est exécuté ni envoyé ; limites contre les fichiers piégés (taille, pages, décompression, caractères) ; erreurs claires (protégé, scanné, non décodable) ; 12 jeux d'essai communs aux deux lecteurs. Saisie de l'audit (Web) : paragraphes choisis comme bio ou légendes (datées), vérifiés et corrigés, source « saisie » et provenance du fichier ; publications sans date signalées à la vérification ; Android à parité (lecture dans un isolat, cartes d'import gardées hors de l'écran).
  - 3 tests (conversion et notation réelle, cas limites, parcours complet).
- **Préférences de confort (Web et Android)** (ADR-0028) : animations « selon l'appareil » ou « réduites » (réglage système toujours respecté), sons du kit désactivés par défaut avec volume et essai, joués seulement sur action de l'utilisateur (fin d'audit, rapport prêt, plan créé, tâche terminée, export), mémorisés sur l'appareil.
  - 3 tests Web et 4 tests Android (lecture tolérante, réglages mémorisés et appliqués, sons et vibrations seulement s'ils sont activés, double vibration en fin d'audit). Android : sons en mode « sonorisation » (mode silencieux respecté), vibrations légères désactivables.
- **Vos données (Web et Android)** (ADR-0027) : export JSON de toutes les données du compte (profil, espaces, audits, preuves, plans) généré sur l'appareil ; suppression d'un espace par son propriétaire (nom exact) ; suppression du compte (« SUPPRIMER ») par `delete_my_account`, puis déconnexion.
  - 3 tests Web et 3 tests Android (contenu de l'export, suppression du compte avec erreur puis reprise, suppression d'un espace, accessibilité) ; 14 assertions pgTAP. Sur Android, le fichier est enregistré à l'emplacement choisi (sélecteur du système).
- **Import d'exports de publications (Web et Android)** (ADR-0026) : CSV ou XLSX lu sur l'appareil (jamais envoyé), limites contre les fichiers piégés, correspondance des colonnes proposée et modifiable, aperçu, valeurs illisibles laissées vides (N/D) et signalées, lignes hors période écartées, confirmation explicite ; provenance avec nom et empreinte SHA-256 ; source « saisie » si les données importées sont modifiées.
  - 15 tests Web et 12 tests Android (CSV, XLSX construit en test, bombe zip, dates, formats, N/D, empreinte, parcours complet jusqu'à l'enregistrement, modification, fichiers refusés, accessibilité) ; sélecteur de fichiers du système sur Android (aucune permission de stockage).
- **Historique (Web et Android)** (ADR-0025) : section « Évolution » de la page d'audit — comparaison avec un audit antérieur par le moteur (raisons affichées si non comparables, recalcul sur les critères communs signalé, évolution en points, écarts par critère) ; suppression confirmée d'un audit avec ses résultats et ses plans (`delete_audit`).
  - 8 tests Web et 8 tests Android (comparaison, non-comparabilités, données incomplètes, choix de l'audit, suppression avec confirmation, erreur et reprise, archivage, accessibilité) ; 12 assertions pgTAP.
- **Rapport PDF (Web et Android)** (ADR-0024) : « Télécharger le rapport PDF » (Web) et « Partager le rapport PDF » (Android, feuille de partage du système) sur la page d'audit ; génération sur l'appareil (pdf-lib chargé seulement au clic) : en-tête avec le symbole validé, synthèse (score, couverture, fiabilité, dimensions, N/D), recommandations, plan d'action, critères, sources, méthode et limites, pages numérotées ; Inter statique identique au Web et sur Android ; 0,4 s pour 4 pages.
  - 10 tests Web et 10 tests Android (modèle fidèle aux mêmes textes, PDF réel — relu par extraction du texte sur le Web —, découpage des lignes, polices identiques, bouton et reprise après erreur) ; script de polices reproductible.
- **Plan d'action (Web et Android)** (ADR-0023) : depuis la page d'un audit, choix des recommandations retenues, création par `create_action_plan` (une transaction, idempotente, recommandations passées à « retenue »), tâches avec échéance selon la priorité, changement d'état immédiat annulé en cas de refus, progression en nombres réels, lecture seule si l'espace est archivé.
  - 7 tests Web et 6 tests Android (construction du plan et échéances identiques, progression, tri, parcours avec reprise sans doublon, refus du serveur, archivage, accessibilité) ; 13 assertions pgTAP.
- **Audit Core de bout en bout (Web et Android)** (ADR-0021, ADR-0022) : nouvel audit depuis la fiche d'espace (paramètres, profil, statistiques, publications, mots-clés), champ vide = N/D et absence explicite, attestation des sources, analyse sur l'appareil, aperçu, enregistrement par `save_core_audit` (une transaction suivant le pipeline, idempotent, preuves UUID), page de résultat (score, dimensions, recommandations priorisées, critères, sources et méthode), liste des audits de l'espace.
  - 12 tests Web et 11 tests Android (fuseaux et nombres, saisie → moteur, charge utile cohérente avec la base, parcours complet avec reprise sans doublon, conservation de la saisie, erreurs, accessibilité, référentiel embarqué identique) ; 16 assertions pgTAP (pipeline, N/D, idempotence, résultats figés, atomicité, isolation).
- **Portefeuille et fiche d'espace (Web et Android)** (ADR-0020) : entrée Clients pour les modes SMM et agence, filtre actifs/archivés, ajout sans doublon ; fiche avec identité, profil d'activité (contact professionnel), objectifs (cible vide = N/D), profils sociaux (URL HTTPS du domaine officiel, nettoyée, jamais consultée par le serveur), conversion prospect → client, archivage en lecture seule ; pages chargées à la demande.
  - 30 tests Web et 8 tests Android (parcours complets, contrôles des champs, doublons, droits, accessibilité, URL de profils).
- **Premier accueil (Web et Android)** (ADR-0019) : choix du mode (entreprise, créateur, SMM, agence simplifiée) puis premier espace ou premier client/prospect (secteur du référentiel, pays, ville, fuseau) ; fonction SQL `setup_workspace` atomique et idempotente (nouvelle tentative sans doublon) ; accueil listant les espaces réels ; mode affiché dans le profil.
  - 14 tests Web et 12 tests Android (parcours entreprise et SMM, validation, reprise sans doublon, secteurs indisponibles, accessibilité, UUID v4) ; 17 assertions pgTAP.
- **Authentification Android** (ADR-0018) : mêmes parcours et règles que le Web, liens de retour `com.strateo.app://login-callback`, session et vérificateur PKCE dans le stockage chiffré, Riverpod (session, profil, thème mémorisé), go_router (redirection pure testée), coque avec barre inférieure (Accueil, Profil), confidentialité, écran « configuration requise ».
  - 52 tests Android de plus : parcours complets avec doubles en mémoire, configuration, mot de passe, erreurs Supabase, routage, cibles tactiles, libellés et contraste.
- **Web** : React/Vite/TS + Tailwind 4 branché sur les tokens, composants du Design System (boutons, champs, cartes, badges, messages, états vide/erreur/chargement, jauge du Stratéo Score, progression d'audit), galerie `/#/design-system` ; 24 tests dont audit axe-core et contrastes ; build 279 Ko JS (88 Ko gzip).
- **Laboratoire des moteurs** (`#/laboratoire`, ADR-0015) : outil interne pour essayer les moteurs sur ses propres données (texte, images, statistiques, score, recommandations), calculs dans le navigateur, absent des builds de production sauf `VITE_LABORATOIRE=1` ; faits repris des mesures seulement s'ils correspondent exactement au catalogue. 42 tests (lecture des saisies, faits établis à la main, parcours complets, axe-core).
- **Android** : Flutter Material 3, thèmes issus des tokens, composants du Design System miroirs du Web (dont jauge du score et progression d'audit), galerie ; 23 tests : comportements, contraste du texte rendu en clair et sombre, cibles tactiles, goldens, réduction du mouvement.
- **Base de données** (`supabase/`) : 15 migrations (42 tables, RLS partout, anonymes sans accès), clés composites anti-références croisées, pipeline d'audit à transitions contrôlées, résultats figés après la fin d'un audit, quotas IA atomiques, bucket privé par espace. 106 assertions pgTAP (isolation/IDOR, escalade de rôle, références croisées, N/D ≠ 0, stockage, quotas, suppression) ; tests de mutation : les failles introduites sont détectées.
- **Sécurité** : aucun secret détecté (gitleaks), `pnpm audit` sans vulnérabilité, actions GitHub épinglées par SHA, permissions minimales.

## Mesures

| Indicateur | Objectif | Mesure |
|---|---|---|
| Tests automatisés | 100 % verts | 1367 tests verts (368 TS moteurs, 58 passerelle IA, 347 Web, 177 Dart moteurs, 208 Android, 209 pgTAP) |
| Taille APK | < 50 Mo | Mesurée par `android-ci` (résumé du job) |
| Démarrage, score, PDF | < 3 s, < 1 s, < 5 s | PDF : 0,4 s pour 4 pages (Web, mesuré et vérifié par test) ; démarrage et score non mesurés (phases 10–12) |

## En attente du propriétaire

| Sujet | Bloque | Détail |
|---|---|---|
| SMTP gratuit + domaine d'envoi | Phase 9 | Indispensable : le SMTP intégré n'écrit qu'aux membres de l'équipe. |
| Cloudflare (compte, jeton restreint Pages, ID de compte) | Phase 14 | Secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. |
| Clé de signature Android | Phase 13 | Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. |
| Activation de l'IA (facultatif) | — | Décision : fournisseur (Gemini niveau gratuit facturation désactivée, ou Ollama sur une machine autorisée), acceptation de l'usage des données du niveau gratuit, puis secrets de l'Edge Function (`GEMINI_API_KEY`, `AI_ENABLED`, limites) et déploiement. Le mode Core fonctionne sans. |
| Client OAuth Google (facultatif) | Phase 9 | Connexion Google. |
| Licence du code | — | Dépôt public sans licence = tous droits réservés (ADR-0003). |
| Protection de la branche `main` | — | Paramètre du dépôt à activer (PR + CI obligatoires). |

## Journal

| Date | Changement |
|---|---|
| 2026-12-01 | Audit du kit, plan, ADR 0001–0008, initialisation du monorepo, moteur de score TS/Dart à parité, squelettes Web et Android, CI. |
| 2026-12-01 | Phase 6 : schéma PostgreSQL V1, RLS, stockage, tests pgTAP, workflow `database-tests`, ADR-0009. Règle : PR fusionnées par Claude dès CI verte. |
| 2026-12-01 | Laboratoire des moteurs (outil Web interne, ADR-0015) : texte, images, statistiques, score et recommandations sur ses propres données. |
| 2026-12-02 | Phase 9 : textes d'un PDF dans la saisie de l'audit sur Android (parité ADR-0036) ; version Web fusionnée (#54). |
| 2026-12-02 | Phase 9 : textes d'un PDF dans la saisie de l'audit sur le Web (ADR-0036) ; lecteur fusionné (#53). |
| 2026-12-02 | Phase 9 : lecteur de PDF textuel sur l'appareil, Web et Android à parité (ADR-0036) ; visuels de l'audit sur Android fusionnés (#52). |
| 2026-12-02 | Phase 9 : visuels publiés et kit de marque dans l'audit sur Android (parité ADR-0035) ; version Web fusionnée (#51). |
| 2026-12-02 | Phase 9 : visuels publiés et kit de marque dans l'audit sur le Web (ADR-0035) ; outils Android fusionnés (#50). |
| 2026-12-02 | Phase 9 : outils sur Android (parité ADR-0034) ; version Web fusionnée (#49). |
| 2026-12-02 | Phase 9 : outils sur le Web (texte, visuel, palette, calculateur, ADR-0034) ; kit de marque Android fusionné (#48). |
| 2026-12-02 | Phase 9 : kit de marque sur Android (parité ADR-0033) ; version Web fusionnée (#47). |
| 2026-12-02 | Phase 9 : kit de marque sur le Web (fiche, profil, rapport PDF, export) ; migration du kit de marque déployée (#46). |
| 2026-12-02 | Phase 9 : kit de marque, données (logos du client et du préparateur en base, PNG réduit, ADR-0033) ; plans hors connexion Android fusionnés (#45). |
| 2026-12-02 | Phase 9 : plans d'action hors connexion et conflits par version sur Android (parité ADR-0032) ; version Web fusionnée (#44). |
| 2026-12-02 | Phase 9 : plans d'action hors connexion et conflits explicites par version (Web, ADR-0032) ; copie des lectures Android fusionnée (#43). |
| 2026-12-02 | Phase 9 : données déjà consultées relues sans réseau sur Android (parité ADR-0031) ; version Web fusionnée (#42). |
| 2026-12-02 | Phase 9 : données déjà consultées relues sans réseau et session gardée hors connexion (Web, ADR-0031) ; service worker fusionné (#41). |
| 2026-12-02 | Phase 9 : application Web chargeable sans réseau (service worker écrit à la main, ADR-0030) ; hors connexion Android fusionné (#40). |
| 2026-12-02 | Phase 9 : audit Core sur Android (moteur Dart local, référentiel embarqué, table de fuseaux), ADR-0022 ; `save_core_audit` en production. |
| 2026-12-02 | Phase 9 : audit Core de bout en bout (Web) et fonction `save_core_audit`, ADR-0021. |
| 2026-12-02 | Phase 9 : portefeuille de clients et fiche d'espace (Web puis Android), ADR-0020. |
| 2026-12-02 | Phase 9 : premier accueil Android (parité Web) ; migration `creation_espace` appliquée en production ; cache Gradle et nouvelles tentatives contre les refus 429 de Maven Central. |
| 2026-12-02 | Phase 9 : premier accueil Web (mode, premier espace ou client), fonction `setup_workspace` idempotente, ADR-0019. |
| 2026-12-01 | Phase 9 : authentification Android (PKCE, liens de retour, session chiffrée), ADR-0018 ; configuration d'authentification appliquée au projet distant par le workflow `supabase-config` (règles du mot de passe, URL de redirection, changement de mot de passe sécurisé). |
| 2026-12-01 | Phase 9 : authentification Web (PKCE, sans énumération), routeur, coque, profil, ADR-0017. |
| 2026-12-01 | **Phase 8 terminée** : critères de fin du plan vérifiés en CI. |
| 2026-12-01 | Phase 8 : passerelle IA (contrat strict, minimisation, consentement, quotas, cache, mode dégradé), Edge Function vérifiée sous Deno, ADR-0016. |
| 2026-12-01 | Phase 8 : moteur d'audit Core TS/Dart (faits, notation sans IA, périmètres, pipeline), ADR-0014 ; secrets Supabase configurés par le propriétaire, déploiement des migrations par GitHub Actions opérationnel. |
| 2026-12-01 | Phase 7 terminée : symbole vectoriel validé par le propriétaire ; icônes Android (adaptative, monochrome, lancement), favicon, icônes et manifeste PWA. |
| 2026-12-01 | Phase 8 : 164 règles de recommandation structurées, catalogue de faits, moteur TS/Dart à parité, migration, ADR-0013. |
| 2026-12-01 | Phase 8 : moteur visuel TS/Dart à parité, formats d'image sourcés, ADR-0012. |
| 2026-12-01 | Phase 8 : moteur éditorial TS/Dart à parité, lexique unique généré, ADR-0011. |
| 2026-12-01 | Phase 8 : moteur de statistiques TS/Dart à parité, ADR-0010, CI des moteurs Dart généralisée. |
| 2026-12-01 | Phase 7 : proposition vectorielle mesurée du symbole (script reproductible), soumise à validation. |
| 2026-12-01 | Phase 7 (Android) : composants miroirs, galerie, contraste mesuré sur le rendu, goldens ; textes d'aide et d'erreur en 14 px. |
| 2026-12-01 | Phase 7 (Web) : Design System, rouge d'erreur accessible #D5283B pour les surfaces portant du texte (ADR-0004). |
| 2026-12-01 | Projet distant : ancien COUPON PRO IA PROD réactivé, vérifié vide, 7 migrations appliquées et vérifiées ; contrôles de sécurité ; workflow `database-deploy` ; configuration publique `config/supabase.public.json`. |
