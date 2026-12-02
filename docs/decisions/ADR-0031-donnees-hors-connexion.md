# ADR-0031 — Données déjà consultées relues sans réseau ; session gardée hors connexion

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : avec ADR-0029 (file d'attente) et ADR-0030 (application chargeable sans réseau), l'application s'ouvre hors connexion mais ses écrans restent vides : le cache des requêtes n'existe qu'en mémoire. Deux autres défauts apparaissent : (1) une nouvelle lecture qui échoue alors que des données sont déjà affichées remplaçait l'écran par une erreur ; (2) au-delà d'une heure (durée du jeton d'accès), Supabase ne peut pas renouveler la session sans réseau et `getSession()` répond « aucune session » tout en la gardant : l'application affichait la page de connexion. Contraintes : offres gratuites, dépendances vérifiées, isolation stricte entre comptes, données sur l'appareil limitées au nécessaire.

## Décision

1. **Copie des données consultées sur l'appareil** : `PersistQueryClientProvider` de TanStack Query avec `createAsyncStoragePersister` (**@tanstack/react-query-persist-client 5.108.4 et @tanstack/query-async-storage-persister 5.108.4, MIT**, même version que TanStack Query) sur IndexedDB via **idb-keyval 6.3.0 (Apache-2.0, sans dépendance, ~0,6 Ko)**, base `strateo-cache` distincte de la file d'attente. Coût : +1,5 Ko compressés sur le paquet initial. Erreur du navigateur (navigation privée, quota) : copie absente, application inchangée.
   - **Seules les lectures réussies** des familles `profile`, `sectors`, `workspaces`, `workspace`, `audits`, `audit`, `plan` sont copiées ; toutes leurs clés contiennent l'identifiant du compte. Jamais l'export de données ni les réponses d'erreur.
   - **Sept jours au plus** (`maxAge`, et durée en cache alignée) ; une copie plus ancienne est ignorée et supprimée.
   - **Forme des données** : la copie porte l'empreinte de la couche de données (`src/data`, hors tests), calculée au build. Une copie écrite par une version dont cette couche diffère est ignorée ; d'une version à l'autre sans changement de la couche, elle reste valable (un onglet resté sur l'ancienne version hors connexion ne l'efface pas).
   - **Déconnexion** (y compris suppression du compte, session révoquée, déconnexion dans un autre onglet) : cache en mémoire vidé et copie supprimée de l'appareil, après la restauration éventuelle pour qu'elle ne revienne pas.
2. **Données affichées malgré une nouvelle lecture en échec** : les écrans n'affichent l'erreur (avec « Réessayer ») que si aucune donnée n'est disponible (`isLoadingError`) ; sinon ils gardent les données. Hors connexion, le bandeau précise que les données affichées sont celles déjà consultées sur l'appareil.
3. **Session gardée hors connexion** : si `getSession()` échoue pour une **erreur réseau** (`AuthRetryableFetchError`), le compte est relu dans la session enregistrée par Supabase sur l'appareil (identifiant et adresse seulement, jamais les jetons, et seulement si un jeton de renouvellement est présent). Le renouvellement reprend au retour du réseau ; s'il est refusé (session révoquée, compte supprimé), Supabase supprime la session et l'application se déconnecte (copie supprimée). Toute autre erreur : déconnecté. L'événement initial de Supabase (vide dans ce cas) est ignoré : l'état initial vient de `currentUser()`. La clé de stockage de la session est rendue explicite, avec la valeur par défaut de Supabase (sessions existantes conservées).

## Conséquences

- Hors connexion, l'utilisateur relit son profil, ses espaces, la fiche d'un espace, ses audits et leurs plans d'action déjà consultés, et peut mettre des audits en attente même après l'expiration du jeton d'accès.
- La page de confidentialité décrit cette copie (contenu, durée, suppression à la déconnexion). Une personne ayant accès au navigateur pourrait la lire tant que le compte reste connecté, comme les pages déjà ouvertes : sur un appareil partagé, se déconnecter.
- Sécurité : relire le compte sur l'appareil ne donne aucun accès au serveur (RLS et jetons inchangés) ; une valeur modifiée à la main n'ouvre que la copie locale portant cet identifiant.
- Tests : règles de copie, IndexedDB, parcours (copie relue après rechargement sans réseau malgré l'échec des nouvelles lectures, supprimée à la déconnexion, ignorée si la forme des données diffère ou si elle a plus de sept jours), passerelle (compte relu seulement sur erreur réseau, lecture de la session, événement initial ignoré).
- À suivre : parité Android (cache des lectures sur l'appareil), plans d'action et tâches dans la file d'attente.
