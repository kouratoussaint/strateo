# ADR-0006 — IA désactivée par défaut, passerelle interchangeable

**Statut** : Acceptée · 2026-12-01

## Contexte
Le niveau gratuit de l'API Gemini autorise Google à utiliser les contenus pour améliorer ses produits, avec relecture humaine possible. Les données des clients d'un SMM peuvent être confidentielles.

## Décision
- `AI_ENABLED=false`, `PAID_SERVICES_ALLOWED=false`, `AI_DAILY_LIMIT=0` par défaut.
- Appels IA **uniquement côté serveur** (Edge Function `ai-gateway`), jamais depuis les applications.
- Adaptateurs : `core` (toujours disponible, aucune IA), `gemini` (niveau gratuit), `ollama` (machine autorisée). Aucun basculement automatique vers un service payant.
- Transmission à un fournisseur dont les conditions autorisent la réutilisation des données : **bloquée par défaut**, activable par espace avec consentement explicite enregistré (`consent_records`).
- Sortie IA validée par schéma JSON strict ; l'IA note des critères avec preuves, ne calcule jamais le score global.
- Quotas atomiques (utilisateur, espace, global), cache par empreinte + version + espace, tentatives bornées.
