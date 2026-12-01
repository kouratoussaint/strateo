# Moteur de statistiques (analytics-engine)

Calculs déterministes de `docs/specifications/04-score.md` (« Statistiques ») selon ADR-0010, en deux langages à parité (ADR-0007) :

- `ts/` — paquet `@strateo/analytics-engine` (Web, Edge Functions)
- `dart/` — paquet `strateo_analytics_engine` (Android, hors connexion)

| Fonction | Rôle |
|---|---|
| `analyzePosts(posts, options)` | Volume, fréquence, semaines actives, plus long silence, ancienneté, variation des intervalles, diversité des formats, interactions (total, moyenne, par format), taux moyen par portée ; répartitions par jour, heure et format. |
| `analyzeAccount(input)` | Taux par portée, taux par abonnés (ratio cumulé), croissance de l'audience. |
| `interactionsGrowth(current, previous)` | Évolution entre deux périodes de durées comparables (±10 %). |

Chaque mesure : valeur non arrondie **ou** raison N/D, unité et définition affichable. `postsComplete: false` (défaut) rend N/D tout ce qui suppose la liste exhaustive des publications.

Tests : `tests/fixtures/analytics/cases.json` (oracle Python indépendant) et corpus de parité généré par `pnpm parity:generate`.
