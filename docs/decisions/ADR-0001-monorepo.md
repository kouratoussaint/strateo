# ADR-0001 — Monorepo pnpm + Flutter

**Statut** : Acceptée · 2026-12-01

## Contexte
La spécification impose un monorepo (`apps/android`, `apps/web`, `packages/*`, `frameworks`, `supabase`, `prompts`, `tests`, `docs`, `.github/workflows`) et des référentiels partagés entre Dart et TypeScript.

## Décision
- **pnpm workspaces** pour le TypeScript (pnpm 10, Node 22 LTS, versions verrouillées par `pnpm-lock.yaml`).
- **Flutter 3.50.1 / Dart 3.14** pour Android, version épinglée en CI.
- Chaque moteur a deux implémentations sœurs : `packages/<moteur>/ts` (paquet npm `@strateo/<moteur>`) et `packages/<moteur>/dart` (paquet Dart `strateo_<moteur>`).
- Les paquets listés par la spécification (`audit-engine`, `analytics-engine`, `visual-engine`, `editorial-engine`, `recommendation-engine`, `ai-gateway`, `social-connectors`, `shared-types`) sont **créés au moment où ils reçoivent du code testé**, pas sous forme de dossiers vides.
- Les ressources de référence (`frameworks/`, `design/`, `tests/fixtures/`) restent à la racine et sont lues par les deux langages.

## Versions retenues (vérifiées le 2026-12-01)
- **TypeScript 6.0.3** et non 7.0 : `typescript-eslint` 8.74 n'accepte pas encore TypeScript ≥ 6.1.
- **Flutter 3.50.1** : `package:flutter/material.dart` y est déprécié ; l'application utilise le paquet officiel `material_ui` (éditeur flutter.dev).
- React 19.3, Vite 8.4, Vitest 5.1, ESLint 10.

## Conséquences
Une seule CI, des tests de parité possibles, pas de duplication des référentiels.
