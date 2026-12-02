# ADR-0030 — Application Web chargeable sans réseau : service worker écrit à la main

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : ADR-0029 (file d'attente) laissait à suivre le chargement de l'application sans réseau. Sans service worker, ouvrir ou recharger Stratéo hors connexion affiche l'erreur du navigateur, même si des audits attendent d'être envoyés. Le Web est servi par Cloudflare Pages (fichiers statiques, noms versionnés par empreinte). Contraintes : offres gratuites, dépendances vérifiées, données mobiles coûteuses pour une partie des utilisateurs, sons téléchargés seulement s'ils sont activés (ADR-0028).

## Options étudiées

1. **vite-plugin-pwa / Workbox** (MIT) : complet, mais ajoute environ 270 paquets au dépôt et, à la date de la décision, 3 alertes de sécurité modérées dans ses dépendances de build (glob, minimatch) ; l'audit des dépendances (`pnpm audit`) de la CI les aurait signalées.
2. **Service worker écrit à la main, généré au build** par une petite extension Vite du dépôt : aucune dépendance, comportement entièrement testé.

Choix : **option 2**.

## Décision

1. **Génération** (`apps/web/pwa/plugin.ts`, extension Vite appliquée au build seulement) : à partir des fichiers produits et du dossier public, écrit `/sw.js` depuis `pwa/sw-template.js` avec trois listes :
   - **préchargé à l'installation** : la page, le code de l'application (y compris les pages chargées à la demande), le style, la police Inter (alphabet latin), les icônes et le manifeste — environ 0,5 Mo compressés au build de la décision ;
   - **mis en cache à la première utilisation** : le rapport PDF (moteur pdf-lib, polices Inter statiques et symbole, environ 0,6 Mo compressés), les alphabets non latins de la police et le logo horizontal (non affiché par l'application) ; un rapport généré une fois en ligne peut ensuite l'être hors connexion ;
   - **ignoré** : les sons (jamais téléchargés par le worker), les cartes de source, les licences et les fichiers d'hébergement.
   La version (nom du cache `strateo-<empreinte>`) dérive du contenu de tous les fichiers pris en charge : tout fichier modifié, même sans changement de nom, produit une nouvelle version.
2. **Comportement** : navigation → réseau d'abord (version à jour), sinon l'application en cache ; fichiers de l'application → cache d'abord ; fichiers à la demande → cache, sinon réseau puis mise en cache des seules réponses complètes (200). **Aucune requête vers une autre origine n'est interceptée** : les données de l'API Supabase ne passent jamais par ce cache. Seules les lectures (GET) sont prises en charge.
3. **Mises à jour** : à l'activation, seules les anciennes versions de Stratéo sont supprimées (préfixe `strateo-`). Pas d'activation forcée (`skipWaiting`) : un onglet ouvert garde une version cohérente (page et morceaux de la même version), y compris les morceaux retirés du serveur par un nouveau déploiement ; la nouvelle version s'applique au chargement suivant, une fois les onglets fermés.
4. **Enregistrement** dans `main.tsx`, en production seulement (jamais en développement ni dans les tests).
5. **En-têtes Cloudflare Pages** (`public/_headers`) : `/sw.js` toujours revalidé ; `/assets/*` (noms versionnés) gardés un an, immuables, ce qui évite aussi de retélécharger les fichiers inchangés lors d'une nouvelle version du worker.

## Conséquences

- Tests : génération (listes, exclusions, stabilité et changement de version) et comportement du worker exécuté dans un environnement simulé (installation, activation, réseau d'abord, cache d'abord, mise en cache à la demande, API et écritures non interceptées).
- À suivre : lecture hors connexion des données déjà consultées (persistance du cache de requêtes) et maintien de la session hors connexion quand le jeton d'accès a expiré (décision séparée).
- Android n'est pas concerné (application installée).
