<p align="center">
  <img src="design/branding/logo_horizontal_fond_sombre.png" alt="Stratéo — Votre stratégie digitale, intelligemment." width="420">
</p>

# Stratéo

**Votre stratégie digitale, intelligemment.**

Application professionnelle d'audit digital, d'analyse des réseaux sociaux et de recommandations explicables, pensée pour le Burkina Faso et l'Afrique francophone (français, FCFA). Elle s'adresse aux entrepreneurs, créateurs, Social Media Managers, consultants et agences, avec une gestion multiclients isolée dès la V1.

> Statut : **initialisation** — voir [`SUIVI.md`](SUIVI.md). Aucune fonctionnalité n'est annoncée comme disponible tant qu'elle n'est pas testée.

## Contenu du dépôt

| Dossier | Rôle |
|---|---|
| `apps/web` | Application Web — React, Vite, TypeScript (Cloudflare Pages) |
| `apps/android` | Application Android — Flutter/Dart (distribution GitHub Releases) |
| `packages/score-engine` | Moteur Stratéo Score, implémentations TypeScript (`ts/`) et Dart (`dart/`) à parité |
| `frameworks` | Référentiel : 8 dimensions, 80 critères, plateformes, secteurs, règles ; schémas JSON |
| `prompts` | Prompt système et contrat de réponse de l'IA |
| `design` | Tokens, logo original, planches de direction artistique, sons |
| `supabase` | Migrations PostgreSQL, politiques RLS, Edge Functions |
| `tests/fixtures` | Fixtures partagées Dart/TS |
| `docs` | Spécifications du kit, audit, décisions (ADR), guides |

## Démarrage

Prérequis : Node 22, pnpm 10, Flutter 3.50.1 (Dart 3.14).

```bash
pnpm install
pnpm validate:frameworks   # schémas et poids du référentiel
pnpm test                  # tests TypeScript (moteurs + Web)
pnpm --filter @strateo/web dev

cd packages/score-engine/dart && dart pub get && dart test
cd apps/android && flutter pub get && flutter analyze && flutter test
```

Copier `.env.example` en `.env.local` pour le développement. **Aucun secret ne doit être commité.**

## Documentation

- [Plan de développement](PLAN.md) · [Suivi](SUIVI.md)
- [Audit du kit](docs/00-audit-kit.md) · [Décisions techniques](docs/decisions/README.md)
- [Spécifications d'origine](docs/specifications/)

## Principes non négociables

Aucune statistique inventée · N/D différent de zéro · données importées traitées comme non fiables · aucune collecte non autorisée ni mot de passe de réseau social · isolation stricte des espaces clients · IA facultative, côté serveur, désactivée par défaut · logo original inchangé.

## Licence

Aucune licence n'est accordée pour l'instant : tous droits réservés (voir ADR-0003).
