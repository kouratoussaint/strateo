# ADR-0002 — Environnements compatibles avec les offres gratuites

**Statut** : En attente du propriétaire (création du projet Supabase) · 2026-12-01

## Contexte
La spécification souhaite dev/staging/prod séparés « selon quotas ». L'offre Supabase Free limite à **2 projets actifs** par organisation (les projets en pause ne comptent pas), met en pause après une semaine d'inactivité et n'inclut pas de sauvegarde automatique. L'organisation FASOSOFT contient déjà `COUPON PRO IA STAGING` (actif) et `COUPON PRO IA PROD` (en pause).

## Décision proposée
- **dev** : Supabase local (CLI + Docker) sur poste et dans GitHub Actions — gratuit, illimité.
- **staging/bêta** : un seul projet distant `strateo` (région UE proche de l'Afrique de l'Ouest), qui servira aussi de production pendant la bêta.
- **prod séparée** : seulement quand un second emplacement gratuit existe ou après accord de dépense.
- Sauvegardes : export `pg_dump` chiffré planifié par GitHub Actions, restauration testée (phase 6).
- Migrations distantes appliquées uniquement par le workflow `database-deploy`, déclenché manuellement, avec blocage des opérations destructrices.

## Points à trancher par le propriétaire
Créer le projet dans FASOSOFT (occupera le 2e emplacement actif, empêchant de réactiver `COUPON PRO IA PROD` sans en mettre un autre en pause) ou dans une nouvelle organisation gratuite.
