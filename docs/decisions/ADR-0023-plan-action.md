# ADR-0023 — Plan d'action issu d'un audit : création atomique et idempotente, suivi des tâches

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : spécification MVP « plan d'action », tables `action_plans` / `action_tasks` (ADR-0009), recommandations priorisées enregistrées par `save_core_audit` (ADR-0021).

## Contexte

Un audit produit des recommandations priorisées (niveau très haute, haute, moyenne, basse). L'utilisateur doit pouvoir en faire un plan concret sur 30 jours et suivre l'avancement, sans doublon en cas de coupure réseau et sans afficher de progression inventée.

## Décision

1. **Fonction SQL `create_action_plan(p_plan jsonb)`**, `SECURITY INVOKER` (la RLS s'applique : `private.can_write`, donc propriétaire, manager ou collaborateur d'un espace actif). En une transaction : le plan, ses tâches (1 à 200) et le passage des recommandations retenues de `open` à `accepted`. Toute erreur annule l'ensemble.
2. **Idempotence** : les identifiants du plan et des tâches sont produits par le client (UUID v4) avant le premier envoi ; un nouvel envoi du même plan renvoie l'identifiant existant sans rien recréer. Un identifiant appartenant à un autre espace est refusé (`42501`).
3. **Construction du plan sur l'appareil** : une tâche par recommandation cochée (toutes cochées par défaut) ; titre = constat, description = action + indicateur de suivi ; échéance selon la priorité — très haute 7 jours, haute 14, moyenne 21, basse ou sans niveau 30 — fixée à midi UTC pour rester le même jour calendaire dans les fuseaux de la zone (UTC−1 à UTC+3).
4. **Suivi** : états À faire, En cours, Terminée, Abandonnée (mise à jour directe sous RLS ; `completed_at` posé par la contrainte existante). Affichage immédiat, annulé si le serveur refuse. **Progression = tâches terminées / tâches non abandonnées**, affichée en nombres réels (« 1 tâche terminée sur 3 ») ; aucun pourcentage ni objectif inventé.
5. Lecture seule si l'espace est archivé ou si le rôle ne permet pas l'écriture (lecteur).

## Conséquences

- Pas de modèle d'IA ni de donnée externe : le plan ne contient que ce que l'audit a justifié.
- La modification fine des tâches (titre, échéance, ajout manuel) et les rappels relèvent de modules ultérieurs (notifications, mode local).
- Migration additive uniquement (`20261202120000_plan_action.sql`), testée par 13 assertions pgTAP (création, acceptation, idempotence, atomicité, plan vide refusé, isolation entre utilisateurs, anonyme refusé).
