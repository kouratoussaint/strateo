# ADR-0016 — Contrat de réponse et passerelle IA (ai-gateway)

**Statut** : Acceptée · 2026-12-01 · complète ADR-0006

## Contexte
L'IA est facultative et désactivée par défaut (ADR-0006). Quand le propriétaire l'activera, elle devra seulement **compléter** le mode Core sur les critères hybrides ou IA, sans jamais calculer le score global, sans inventer de preuve, sans exposer de secret ni de données confidentielles, et sans pouvoir être pilotée par un texte importé.

## Décision
1. **Contrat strict** `prompts/response.schema.json` : notes de critères sur l'échelle 0/25/50/75/100 avec preuves, recommandations, limites ; aucune propriété supplémentaire (donc aucun score global). Validateur embarqué sans dépendance (Deno et Node), vérifié contre le schéma par Ajv ; règles contextuelles en plus : seulement les critères demandés, seulement les preuves fournies, preuve obligatoire pour une note, note nulle hors évaluation, pas de doublon. Réponse non conforme : rejetée.
2. **Données importées = données** : elles sont encodées en JSON dans le message (chaînes échappées) après les consignes ; le prompt système (`prompts/system.md`, copie embarquée vérifiée par test) demande d'ignorer toute instruction qu'elles contiennent ; la validation de sortie neutralise une éventuelle manipulation.
3. **Minimisation** avant envoi : numéros de téléphone et e-mails masqués, paramètres d'URL retirés, textes tronqués à 2 000 caractères ; requête limitée à 15 critères et 50 preuves. Limite : les noms de personnes ne sont pas détectés.
4. **Ordre des contrôles** (`handleAnalysis`) : appartenance à l'espace (RLS) → `AI_ENABLED` et drapeau `ai.generative` → modèle activé (`ai_models`) et fournisseur configuré → consentement `ai_processing` → si le modèle réutilise les données : `AI_ALLOW_DATA_REUSE_PROVIDERS` **et** consentement `ai_provider_data_reuse` → cache (empreinte SHA-256 de la requête minimisée, du modèle et de la version du prompt, par espace) → quotas atomiques utilisateur, espace, global (`consume_ai_quota`, plafond global = minimum du réglage et du modèle) → appel → validation → cache 30 jours → journal (comptages seulement).
5. **Mode dégradé** : tout refus ou échec renvoie `{ mode: "core", reason }` ; l'application continue avec le moteur déterministe, sans note inventée.
6. **Fournisseurs** : Gemini (clé en en-tête `x-goog-api-key`, jamais dans l'URL ; sortie `application/json`, température 0) et Ollama (HTTPS obligatoire, `format: json`). Modèle choisi par l'administrateur dans `ai_models`, jamais codé en dur. Une erreur 429 (quota du fournisseur) n'est jamais retentée et ne déclenche aucune bascule ; au plus 3 tentatives sur erreur serveur, délai ou sortie invalide.
7. **Clés** : uniquement dans les secrets de l'Edge Function. Le projet Gemini doit relever du niveau gratuit, facturation désactivée (`PAID_SERVICES_ALLOWED=false`).
8. **Origines Web** autorisées par liste (`ALLOWED_ORIGINS`) ; corps limité à 256 Kio.

## Conséquences
- Code partagé dans `supabase/functions/_shared/ai/`, testé sous Node (`packages/ai-gateway`, 58 tests) et vérifié sous Deno en CI (`edge-functions` : types avec verrou figé, analyse statique).
- La fonction n'est pas déployée tant que le propriétaire n'a pas décidé d'activer l'IA (clé, modèle, consentements) ; aucune dépense n'est possible dans la configuration par défaut.
