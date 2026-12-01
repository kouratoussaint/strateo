# ADR-0003 — Dépôt public, licence

**Statut** : En attente du propriétaire (licence) · 2026-12-01

## Contexte
Le propriétaire a créé `kouratoussaint/strateo` en **public**. Avantage : GitHub Actions gratuit et sans plafond sur runners standard. Inconvénient (noté par la spec) : le code et le référentiel de score sont visibles.

## Décision
- Aucun secret, donnée client ou donnée réelle dans le dépôt ; secrets dans GitHub Secrets et Supabase uniquement ; scan de secrets en CI.
- **Aucune licence open source n'est ajoutée** : sans fichier LICENSE, le code reste « tous droits réservés ». Le choix d'une licence (propriétaire, AGPL, etc.) relève du propriétaire.
- Les workflows de déploiement ne s'exécutent jamais sur des PR externes (forks) et n'exposent aucun secret.
