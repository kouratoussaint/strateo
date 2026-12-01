# ADR-0008 — Clés Supabase publishable/secret

**Statut** : Acceptée · 2026-12-01

## Contexte
Supabase remplace les clés JWT `anon`/`service_role` par des clés `sb_publishable_…` et `sb_secret_…` et annonce l'abandon des anciennes clés fin 2026.

## Décision
- Clients (Android, Web) : URL + clé **publishable** uniquement. Les politiques RLS s'appliquent aux rôles `anon` et `authenticated`.
- Edge Functions et workflows : clé **secret**, stockée dans les secrets Supabase / GitHub, jamais dans le dépôt ni les applications.
- `.env.example` mis à jour en conséquence.
