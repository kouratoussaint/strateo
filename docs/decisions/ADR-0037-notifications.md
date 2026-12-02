# ADR-0037 — Notifications : rappels des tâches et audits synchronisés, créés à la demande, sans service tiers

- Statut : Acceptée (données en production ; centre de notifications Web ; Android à suivre)
- Date : 2026-12-02
- Contexte : 01-produit (« Notifications : fin audit, tâches, synchronisation ; veille V2 ») ; audit du kit (« Firebase Cloud Messaging : gratuit, facultatif ; hors MVP initial ; notifications locales d'abord ») ; la table `notifications` existe (lecture, lecture marquée et suppression par la personne ; création réservée au serveur). Offres gratuites uniquement ; données minimisées ; mode local (ADR-0029 à 0032).

## Décision

1. **Rappels des tâches créés à la demande** par `refresh_notifications()`, appelée par les applications à l'ouverture et à l'affichage du centre de notifications : **aucune tâche planifiée côté serveur** (pas de `pg_cron`), aucun service tiers. Sont rappelées les tâches ouvertes (à faire, en cours) d'un plan actif, dans un espace actif dont la personne est membre, non attribuées ou attribuées à elle, **échues depuis 7 jours au plus ou à échéance le lendemain au plus tard**, en jours locaux du fuseau de l'espace (UTC s'il est inconnu). 100 rappels au plus par appel. La fonction renvoie le nombre de notifications non lues (pastille).
2. **Sans doublon** : clé d'unicité par personne (`task_due:<tâche>:<jour d'échéance>`, `audit_synced:<audit>`). Une échéance déplacée produit un nouveau rappel. **Retirer** une notification la masque (`dismissed_at`) sans l'effacer : un rappel retiré n'est pas recréé tant que l'échéance ne change pas (un effacement l'aurait fait revenir au prochain appel).
3. **Audits enregistrés après une reconnexion** : `record_synced_audits(ids)`, appelée par l'application quand sa file d'attente a envoyé des audits analysés hors connexion (ADR-0029), crée un avis par audit terminé ou partiel d'un espace dont la personne est membre (100 au plus par appel).
4. **Fin d'audit** : déjà signalée sur l'appareil (écran de résultat, vibration facultative, sons désactivés par défaut, ADR-0028) ; aucune notification n'est enregistrée pour un audit fait en ligne (ce serait du bruit). Seul l'enregistrement différé produit un avis.
5. **Droits et minimisation** : seules ces deux fonctions (`SECURITY DEFINER`, bornées à la personne connectée) créent des notifications ; les applications les lisent, les marquent comme lues et les suppriment (politiques existantes). Textes courts tirés des données de la personne (titre de tâche, nom d'espace et de plan, dates) ; notifications retirées depuis plus de 30 jours et lues depuis plus de 90 jours effacées à l'appel suivant.
6. **Hors périmètre** : notifications push (Firebase Cloud Messaging) et notifications système d'Android (permission à demander) : facultatives, à décider plus tard avec le propriétaire ; la table `device_tokens` reste inutilisée.

## Conséquences

- Migration additive `20261202160000_notifications.sql` (colonnes `dedupe_key` avec index unique et `dismissed_at`, deux fonctions) ; tests pgTAP `015-notifications.test.sql` (23 assertions) : fenêtre des échéances, tâches terminées ou sans échéance ignorées, sans doublon, lecture, échéance déplacée, rappel retiré non recréé, effacement permis, avis d'audit (terminé seulement, sans doublon), isolation entre personnes, création directe refusée, minimisation, accès anonyme refusé.
- **Web** : cloche dans l'en-tête avec le nombre de non lues (rappels créés à l'ouverture puis toutes les 30 minutes), page « Notifications » (plus récentes d'abord, non lues signalées, « Ouvrir l'espace », « Marquer comme lue », « Retirer », « Tout marquer comme lu »), liste et pastille relues sans réseau ; après l'envoi de la file d'attente, avis des audits enregistrés (au mieux, sans bloquer la synchronisation). Tests : page (pastille, ordre, isolation, lecture, retrait, lien, accessibilité), liste vide, erreur puis reprise, action refusée, synchronisation.
- À suivre : Android.
