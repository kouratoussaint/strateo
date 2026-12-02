# ADR-0029 — Hors connexion : file d'attente des audits et reprise sans doublon

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : critère d'acceptation « mode hors connexion et reprise sans doublons » ; 02-architecture (« première connexion requise, brouillons, score Core… ; outbox avec UUID, versions, conflits explicites, retry et déduplication ; synchronisation après retour réseau ; informer l'utilisateur »). L'analyse Core tourne déjà sur l'appareil (ADR-0021) et les écritures sont idempotentes par UUID fixé avant le premier envoi (ADR-0019, 0021, 0023).

## Décision

1. **File d'attente sur l'appareil** (`OutboxStore`) : IndexedDB via **Dexie 4.4.7 (Apache-2.0)**, chargé à la première utilisation (morceau séparé de 31 Ko compressés, le démarrage n'est pas alourdi) ; mémoire si IndexedDB est indisponible. Chaque entrée porte l'identifiant de l'objet créé (UUID fixé par l'appareil), le compte, l'espace, le type d'opération, la charge utile, une description, le nombre de tentatives, l'état et le motif d'échec. Un même objet n'est jamais deux fois dans la file ; les entrées sont propres à chaque compte (jamais envoyées sous un autre compte).
2. **Première opération concernée : l'enregistrement d'un audit.** Hors connexion (ou réseau perdu pendant l'envoi), l'audit analysé sur l'appareil est mis en attente au lieu d'échouer ; l'utilisateur en est informé et le retrouve « En attente d'envoi » dans la fiche de l'espace. Les autres modifications demandent une connexion, ce que dit le bandeau hors connexion.
3. **Synchronisation** (`OutboxSync`) : au démarrage, au retour du réseau et toutes les 60 s, une seule à la fois, dans l'ordre de création, avec les **mêmes appels idempotents** qu'en ligne (`save_core_audit` renvoie l'audit existant : aucun doublon même si un envoi a abouti sans réponse). Réseau absent ou erreur passagère (serveur indisponible) : arrêt, l'entrée reste en attente. Refus du serveur (droits, données refusées) : **conflit explicite** — l'entrée passe « Envoi refusé » avec le motif, l'utilisateur choisit « Réessayer » ou « Abandonner cet audit » ; jamais de nouvel envoi automatique d'une entrée refusée.
4. **Requêtes hors connexion** : TanStack Query en mode `offlineFirst` (requêtes tentées puis erreur avec « Réessayer » au lieu d'une attente indéfinie) ; mutations en mode `always` (la mise en attente est décidée par l'application).

## Conséquences

- **Android** : même file et mêmes règles ; stockage dans un fichier du dossier privé de l'application (`path_provider`, écriture atomique, opérations sérialisées, fichier illisible conservé à part plutôt qu'écrasé) ; état du réseau par `connectivity_plus` 7.3.2 (BSD-3) ; synchronisation aussi au retour de l'application au premier plan.
- À suivre : plans d'action et tâches dans la même file, lecture des données mises en cache et chargement de l'application Web sans réseau (PWA, service worker).
- Les audits en attente restent lisibles sur l'appareil jusqu'à leur envoi ; ils ne contiennent que les données saisies ou importées par l'utilisateur pour son propre audit.
