# ADR-0022 — Audit Core sur Android : moteur Dart local, référentiel embarqué, fuseaux sans base

**Statut** : Acceptée · 2026-12-02 · phase 9 · complète ADR-0021

## Contexte
L'audit de bout en bout (ADR-0021) doit fonctionner sur Android avec les mêmes résultats que sur le Web. Le moteur Dart est à parité avec le moteur TypeScript (ADR-0007, ADR-0014). Dart ne fournit pas la base des fuseaux IANA ; un paquet dédié alourdirait l'APK pour 18 fuseaux.

## Décision
1. **Même saisie, même moteur, même charge utile** : brouillon (vide = N/D, absence explicite, trois états), `runCoreAudit` du paquet `strateo_audit_engine`, charge utile de `save_core_audit` identique à celle du Web (clés, méthodes, preuves UUID). Enregistrement idempotent (identifiant fixé avant le premier envoi).
2. **Référentiel embarqué** : copie de `frameworks/reference.json` dans `apps/android/assets/frameworks/` ; un test vérifie qu'elle est identique à l'original (toute modification du référentiel doit mettre la copie à jour, sinon la CI échoue).
3. **Fuseaux** : table des 18 fuseaux proposés (`lib/audit/time.dart`) ; les fuseaux africains de la liste n'ont pas d'heure d'été ; Europe (dernier dimanche de mars → dernier dimanche d'octobre, 01:00 UTC) et Canada (deuxième dimanche de mars → premier dimanche de novembre, 02:00 locale). Les résultats sont vérifiés par les mêmes cas que le Web (Intl). Fuseau inconnu : UTC, sans erreur.

## Conséquences
- Ajouter un pays hors de ces règles impose d'étendre la table (et ses tests) ; l'option d'un paquet de fuseaux reste ouverte si la liste grandit.
- Les écrans Android reprennent les textes du Web (N/D, méthode « sans intelligence artificielle », aucune garantie de résultat).
