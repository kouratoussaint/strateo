# Journal des décisions techniques (ADR)

Chaque décision importante fait l'objet d'un fichier `ADR-NNNN-titre.md` : contexte, décision, conséquences, statut.
Statuts : **Proposée**, **Acceptée**, **Remplacée par ADR-XXXX**, **En attente du propriétaire**.

| ADR | Titre | Statut |
|---|---|---|
| [0001](ADR-0001-monorepo.md) | Monorepo pnpm + Flutter, paquets créés au besoin | Acceptée |
| [0002](ADR-0002-environnements-quotas.md) | Environnements compatibles avec les offres gratuites | Acceptée (projet distant en service) |
| [0003](ADR-0003-depot-public-licence.md) | Dépôt public, absence de licence ouverte | En attente du propriétaire (licence) |
| [0004](ADR-0004-palette-accessible.md) | Rôles sémantiques et variantes accessibles de la palette | Acceptée |
| [0005](ADR-0005-calcul-score.md) | Interprétation du calcul du Stratéo Score | Acceptée (à calibrer) |
| [0006](ADR-0006-ia-passerelle.md) | IA désactivée par défaut, passerelle interchangeable | Acceptée |
| [0007](ADR-0007-parite-dart-ts.md) | Parité des moteurs Dart et TypeScript | Acceptée |
| [0008](ADR-0008-cles-supabase.md) | Clés Supabase publishable/secret | Acceptée |
| [0009](ADR-0009-modele-donnees.md) | Modèle de données multiclient et sécurité | Acceptée |
| [0010](ADR-0010-statistiques.md) | Moteur de statistiques : N/D motivé, échantillons, temps en arithmétique entière | Acceptée |
| [0011](ADR-0011-moteur-editorial.md) | Moteur éditorial : signaux sans note, lexique unique généré, regex communes | Acceptée |
| [0012](ADR-0012-moteur-visuel.md) | Moteur visuel : mesures sans jugement esthétique, arithmétique entière, formats sourcés | Acceptée |
| [0013](ADR-0013-regles-recommandation.md) | Règles de recommandation structurées, faits typés, base affichée, preuve exigée | Acceptée (à calibrer) |
| [0014](ADR-0014-audit-core.md) | Audit Core : faits, notation par paliers, évaluations humaines, périmètres, pipeline | Acceptée (à calibrer) |
| [0015](ADR-0015-laboratoire-moteurs.md) | Laboratoire des moteurs : outil Web interne, absent des builds de production | Acceptée |
| [0016](ADR-0016-passerelle-ia.md) | Contrat strict de réponse IA, minimisation, consentement, quotas, cache, mode dégradé | Acceptée |
| [0017](ADR-0017-authentification-web.md) | Authentification Web (PKCE, liens à usage unique, sans énumération), navigation et coque | Acceptée |
| [0018](ADR-0018-authentification-android.md) | Authentification Android : PKCE et liens de retour, session chiffrée, Riverpod, go_router | Acceptée |
| [0019](ADR-0019-premier-accueil-espaces.md) | Premier accueil (mode, premier espace) et création idempotente des espaces | Acceptée |
| [0020](ADR-0020-fiche-espace-clients.md) | Portefeuille de clients, fiche d'espace, URL de profils sociaux (référence seule) | Acceptée |
| [0021](ADR-0021-audit-de-bout-en-bout.md) | Audit Core de bout en bout : saisie (N/D explicite), analyse locale, enregistrement atomique et idempotent | Acceptée |
| [0022](ADR-0022-audit-android.md) | Audit Core sur Android : moteur Dart local, référentiel embarqué vérifié, table de fuseaux | Acceptée |
| [0023](ADR-0023-plan-action.md) | Plan d'action issu d'un audit : création atomique et idempotente, suivi des tâches | Acceptée |
| [0024](ADR-0024-rapport-pdf.md) | Rapport PDF généré sur l'appareil (pdf-lib sur le Web, pdf/printing sur Android, Inter statique) | Acceptée |
| [0025](ADR-0025-historique-comparaison.md) | Historique : comparaison compatible par le moteur et suppression d'un audit | Acceptée |
| [0026](ADR-0026-imports-exports.md) | Import d'exports de publications (CSV, XLSX) lus sur l'appareil, sans envoi du fichier | Acceptée |
| [0027](ADR-0027-export-suppression-compte.md) | Vos données : export JSON complet, suppression d'un espace et du compte | Acceptée |
| [0028](ADR-0028-preferences-confort.md) | Préférences de confort : animations réduites, sons (désactivés par défaut), vibrations légères | Acceptée |
| [0029](ADR-0029-hors-connexion-file-attente.md) | Hors connexion : file d'attente des audits sur l'appareil, synchronisation idempotente, conflits explicites | Acceptée |
| [0030](ADR-0030-application-hors-connexion.md) | Application Web chargeable sans réseau : service worker écrit à la main, préchargement limité, API jamais interceptée | Acceptée |
| [0031](ADR-0031-donnees-hors-connexion.md) | Données déjà consultées relues sans réseau (copie de 7 jours, supprimée à la déconnexion, Web et Android) ; session gardée hors connexion | Acceptée |
| [0032](ADR-0032-plans-hors-connexion-conflits.md) | Plans d'action hors connexion : file d'attente, changement d'état conditionné par la version, conflits explicites | Acceptée (Web et Android) |
| [0033](ADR-0033-kit-de-marque.md) | Kit de marque : logos du client et du préparateur dans la base, réduits sur l'appareil (PNG 400 px, 200 Ko) | Acceptée (données, Web et Android) |
| [0034](ADR-0034-outils.md) | Outils (texte, visuel, palette, calculateur) : moteurs des audits sur l'appareil, sans enregistrement | Acceptée (Web et Android) |
| [0035](ADR-0035-visuels-audit.md) | Visuels publiés analysés sur l'appareil et kit de marque dans l'audit Core (type Visuel) | Acceptée (Web et Android) |
| [0036](ADR-0036-pdf-textuel.md) | PDF textuel lu sur l'appareil : lecteur minimal maison à parité Web et Android, limites contre les fichiers piégés | Acceptée (Web et Android) |
| [0037](ADR-0037-notifications.md) | Notifications : rappels des tâches et audits synchronisés créés à la demande, sans tâche planifiée ni service tiers | Acceptée (données, Web et Android) |
| [0038](ADR-0038-administration.md) | Administration : vue d'ensemble agrégée (sans donnée personnelle), quotas, erreurs, versions et fonctions, réservée aux personnes désignées | Acceptée (données, page Web) |
| [0039](ADR-0039-objectifs-chiffres.md) | Objectifs chiffrés dans la saisie de l'audit : « non renseigné » (N/D) distinct de « aucun objectif » (constat) | Acceptée (Web et Android) |
| [0040](ADR-0040-statistiques-compte-importees.md) | Statistiques du compte importées d'un export quotidien : abonnés aux bornes, interactions sommées seulement si complètes, portée jamais additionnée | Acceptée (Web et Android) |
| [0041](ADR-0041-audits-et-conseils.md) | Pages Audits et Conseils : tous les espaces ; conseils du dernier audit terminé de chaque espace actif, filtrables | Acceptée (Web et Android) |
| [0042](ADR-0042-accueil-actif.md) | Accueil actif : tâches à échéance, conseils prioritaires non retenus, dernier audit de chaque espace ; aucun compteur inventé | Acceptée (Web et Android) |
| [0043](ADR-0043-zones-de-texte.md) | Contraste du texte des visuels (VISUAL_007) : zones indiquées par l'utilisateur, mesurées sur l'appareil, sans OCR | Acceptée (Web et Android) |
| [0044](ADR-0044-ocr-tesseract.md) | Lecture du texte des captures (OCR) : Tesseract sur l'appareil, servi par l'application, textes vérifiés avant usage | Acceptée (Web et Android) |
| [0045](ADR-0045-emails-authentification.md) | E-mails d'authentification : SMTP Brevo réglé hors dépôt, modèles français versionnés et vérifiés | Acceptée |
| [0046](ADR-0046-publication-pre-versions-android.md) | Pré-versions Android publiées par lancement manuel du workflow (depuis main, pré-version conforme à pubspec, jamais remplacée) | Acceptée |
| [0047](ADR-0047-pdf-scannes.md) | PDF scannés : images des pages extraites sur l'appareil (parité Web/Android), remises à l'endroit, lues par Tesseract | Acceptée (Web et Android) |
| [0048](ADR-0048-recherche-de-profils.md) | Recherche d'un profil par son nom et audit automatique par les API officielles (YouTube d'abord), clé serveur, quotas | Acceptée (serveur, Web et Android) |
| [0049](ADR-0049-bouton-retour.md) | Bouton Retour : écran ou étape d'avant, sinon écran parent ; historique des étapes de l'assistant (navigateur compris) ; fermeture à l'accueil seulement | Acceptée (Web et Android) |
| [0050](ADR-0050-agrandissement-et-redistribution.md) | Texte agrandi à 200 % (Android) et zoom 200 % / largeur 320 px dans Chromium (Web) vérifiés sur tous les écrans | Acceptée (Web et Android) |
| [0051](ADR-0051-mouvement-et-sons.md) | Mouvement aux durées des tokens (transitions, confirmations, fin d'audit, plan), réduction du mouvement partout, sons notification, réseau, ouverture et appuis | Acceptée (Web et Android) |
| [0052](ADR-0052-recette-securite-performances.md) | Recette de sécurité (bombes zip et images corrigées, SSRF, données externes, règles de code) et performances mesurées (APK, score, PDF, démarrage) | Acceptée (Web, Android, serveur) |
| [0053](ADR-0053-contrat-des-lectures.md) | Preuves reliées à leur audit (écran d'un audit enregistré réparé) ; contrat des lectures des clients rejoué contre la base en CI et après déploiement | Acceptée (base, Web, Android, CI) |
| [0054](ADR-0054-audit-lisible.md) | Audit enregistré lisible : recommandations « donnée manquante » seulement si la donnée manque, nom de marque saisi, justifications observées, page resserrée | Acceptée (moteurs, base, Web, Android) |
| [0055](ADR-0055-direction-artistique-vivante.md) | Direction artistique vivante : sombre par défaut, tuiles d'icônes, pastilles des réseaux, avatars, anneaux de score, illustrations originales (3 écrans Web d'abord) | Acceptée (Web, Android) |
| [0056](ADR-0056-facebook.md) | Facebook : connexion de la Page (jeton chiffré 15 minutes, jamais transmis) et lecture par l'adresse, vues uniques à la place de la portée retirée par Meta | Acceptée (serveur) |
