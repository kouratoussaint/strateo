# Moteur d'audit — mode Core (audit-engine)

Audit complet sans IA (ADR-0014), en deux langages à parité (ADR-0007) :

- `ts/` — paquet `@strateo/audit-engine`
- `dart/` — paquet `strateo_audit_engine`

| Fonction | Rôle |
|---|---|
| `runCoreAudit(framework, data)` | Faits → notes des critères → Stratéo Score → recommandations ; état final `completed`/`partial`. |
| `deriveFacts(data)` | Faits du catalogue mesurés à partir du profil, des publications, des légendes, du compte, des visuels, du contexte et des saisies, avec leurs preuves. |
| `scoreCriteria(framework, …)` | Notation par paliers (`frameworks/core-scoring.json`), évaluations humaines, périmètre, N/A par plateforme. |
| `canTransition`, `nextStage`, `progress` | Pipeline identique aux transitions de la base. |

Conventions des données : champ absent = non relevé (N/D) ; `null` = relevé et vide. Les images et zones de texte sont fournies déjà mesurées par le moteur visuel.

Tests : audit complet établi à la main (`tests/fixtures/audit/cases.json`), propriétés, corpus de parité (`pnpm parity:generate`).
