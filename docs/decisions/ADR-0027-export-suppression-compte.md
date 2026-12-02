# ADR-0027 — Vos données : export complet, suppression d'un espace et du compte

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : critère d'acceptation « suppression et export » (07-recette) ; minimisation, consentement et suppression (03-données-sécurité) ; `delete_workspace` et `deletion_requests` déjà présents (ADR-0009).

## Décision

1. **Export (portabilité)** : fichier JSON généré sur l'appareil à partir des données que le compte peut lire (mêmes droits que l'application, RLS) : profil, espaces, fiches, objectifs, profils sociaux, audits avec critères, preuves et recommandations, plans d'action. Format `strateo-export` version 1, daté ; `null` = N/D (jamais 0) ; les fichiers importés n'y figurent pas puisqu'ils ne sont pas conservés (seuls nom et empreinte). Aucun service tiers.
2. **Suppression d'un espace** : `delete_workspace` existant (propriétaire seul, confirmation par le nom exact) désormais accessible depuis la fiche de l'espace ; l'archivage reste proposé comme alternative réversible.
3. **Suppression du compte** : fonction `delete_my_account(p_confirm)` — `SECURITY DEFINER` (seule une fonction de confiance peut supprimer des identifiants), réservée à l'utilisateur authentifié et limitée à **son propre** compte, confirmation « SUPPRIMER » vérifiée par le serveur. En une transaction : espaces dont il est propriétaire supprimés (cascade) avec une demande de purge des fichiers (`pending_storage`), demande « compte » tracée, événement de sécurité minimal (`account.deleted`, sans contenu), puis suppression des identifiants (`auth.users`), qui se propage au profil, aux adhésions et aux sessions. Les espaces des autres personnes sont conservés ; seule l'adhésion est retirée.
4. L'application ferme ensuite la session sur l'appareil (cache vidé) et revient à la connexion.

## Conséquences

- La purge des fichiers du Storage (aucun fichier n'est encore stocké à ce stade) sera assurée par un traitement serveur qui traitera les demandes `pending_storage`.
- Migration additive (`20261202140000_suppression_compte.sql`) ; 14 assertions pgTAP (confirmation exacte, cascade, adhésions retirées, espaces d'autrui conservés, traces, anonyme refusé) exécutées sur la vraie pile Supabase en CI (droits réels sur `auth.users`).
