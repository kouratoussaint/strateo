# ADR-0032 — Plans d'action hors connexion : file d'attente et conflits explicites par version

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : 02-architecture demande une file d'attente « avec UUID, versions, conflits explicites ». ADR-0029 couvre l'enregistrement des audits ; restaient la création d'un plan d'action et le suivi de ses tâches. La création est déjà idempotente par UUID (ADR-0023). Le changement d'état d'une tâche ne l'était pas face aux modifications concurrentes : il écrasait sans le savoir un changement fait entre-temps par un autre membre ou un autre appareil. Chaque ligne porte déjà une `version` incrémentée par le serveur à chaque modification (déclencheur `touch_row`, ADR-0009).

## Décision

1. **Changement d'état conditionné par la version lue**, en ligne comme hors connexion : `update action_tasks set status = … where id = … and workspace_id = … and version = <lue> returning version`. Aucune ligne → **conflit** (`DataError('conflict')`), jamais d'écrasement silencieux. Aucune migration : la colonne et son déclencheur existent.
2. **File d'attente** (même file que les audits, types d'opérations distincts) :
   - `plan.create` (identifiant = celui du plan) : envoyé par `create_action_plan`, idempotent ;
   - `task.status` (identifiant = celui de la tâche) : **un seul changement en attente par tâche** (le dernier choix remplace le précédent en gardant la version de départ) ; revenir à l'état du serveur supprime l'attente.
   - Hors connexion, réseau perdu pendant l'envoi, plan encore en attente ou changement déjà en attente pour cette tâche : mise en attente. L'ordre de création est respecté (le plan avant les changements de ses tâches).
3. **Affichage** : plan en attente présenté avec ses tâches (« Plan enregistré sur cet appareil »), état choisi affiché avec « En attente d'envoi », progression calculée sur les états affichés.
4. **Conflits et refus** (décision de l'utilisateur, jamais automatique) :
   - tâche modifiée ailleurs : « Modifiée ailleurs entre-temps », avec l'état actuel et le choix fait sur l'appareil ; **« Appliquer mon choix »** (renvoyé sur la version actuelle, relue) ou **« Garder l'état actuel »** (changement abandonné) ;
   - plan ou changement refusé (droits, données) : « Réessayer » (même identifiant, sans doublon) ou « Abandonner » (le plan abandonné emporte les changements de ses tâches) ;
   - en ligne, un conflit affiche « Tâche modifiée entre-temps » et relit la version à jour.

## Conséquences

- Tests : dépôt (requête conditionnée, conflit sans ligne), parcours hors connexion (plan puis tâche envoyés dans l'ordre sans doublon, un seul changement par tâche, retour à l'état du serveur, conflit appliqué ou abandonné, conflit en ligne, plan refusé abandonné), pgTAP (version incrémentée, version périmée sans effet, autre utilisateur sans effet).
- La copie des données sur l'appareil (ADR-0031) change de forme (version des tâches) : les copies existantes sont ignorées une fois, comme prévu.
- Android (parité, même comportement) : version des tâches lue et requête conditionnée (`SupabasePlanRepository.setTaskStatus`, vérifiée sur un client HTTP simulé), `plan.create` et `task.status` dans la file (`lib/offline/plan_outbox.dart`), mêmes décisions affichées dans la section du plan ; 7 tests (6 parcours, 1 dépôt).
