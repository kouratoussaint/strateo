# ADR-0002 — Environnements compatibles avec les offres gratuites

**Statut** : Acceptée · 2026-12-01 (mise à jour : projet distant en service)

## Contexte
L'offre Supabase Free limite à **2 projets actifs** par organisation, met en pause un projet après une semaine d'inactivité et n'inclut pas de sauvegarde automatique. L'organisation FASOSOFT contenait `COUPON PRO IA STAGING` (actif) et `COUPON PRO IA PROD` (en pause).

## Décision
- **dev** : Supabase local (CLI + Docker) en CI ; banc PostgreSQL sans Docker (`scripts/db-test-local.sh`) en développement.
- **bêta/production** : projet distant `tyqkdufxzhvjuvlsfssc` (région `eu-north-1`, PostgreSQL 17), configuration publique dans `config/supabase.public.json`.
  - Sur décision du propriétaire, c'est l'ancien projet `COUPON PRO IA PROD`, réactivé puis **vérifié vide** avant réutilisation (aucune table applicative, aucune migration, aucun utilisateur, aucun fichier, aucune Edge Function ; 10 Mo). À renommer `STRATEO` dans le tableau de bord (le connecteur ne le permet pas).
  - Il occupe le 2ᵉ emplacement actif gratuit avec `COUPON PRO IA STAGING`.
- **Amorçage** (2026-12-01) : les 7 migrations initiales ont été appliquées via le connecteur Supabase, chacune vérifiée par empreinte MD5 identique au fichier du dépôt, puis renumérotées selon les fichiers pour que la CLI les reconnaisse.
- **Migrations suivantes** : uniquement via le workflow manuel `database-deploy` (essai à blanc, blocage des opérations destructrices sauf accord explicite après sauvegarde, environnement GitHub `production`).
- **Sauvegardes** : export `pg_dump` planifié par GitHub Actions à mettre en place avant l'ouverture de la bêta (pas de sauvegarde incluse dans l'offre gratuite).
- Prod séparée : seulement quand un emplacement gratuit se libère ou après accord de dépense.

## Conséquences
Pas de staging distant distinct : toute migration est testée sur la vraie pile Supabase locale en CI (`database-tests`) avant le déploiement manuel. Pause automatique après 7 jours sans activité : réactivation depuis le tableau de bord.
