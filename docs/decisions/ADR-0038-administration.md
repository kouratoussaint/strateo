# ADR-0038 — Administration : vue d'ensemble agrégée, quotas, erreurs, versions et fonctions, réservée aux personnes désignées

- Statut : Acceptée (données en production ; page Web)
- Date : 2026-12-02
- Contexte : 01-produit (« Admin : quotas, erreurs, versions, feature flags ») ; 05-ux-design (« Web : … outils et admin ») ; 03-donnees-securite (`app_settings`, `feature_flags`, `ai_models` : configuration admin ; « pas d'auto-attribution de rôle » ; clés privilégiées jamais exposées) ; offres gratuites uniquement, aucune activation payante sans accord du propriétaire ; minimisation des données.

## Décision

1. **Désignation côté serveur seulement** : table `platform_admins` (RLS sans politique, aucun droit pour les applications) ; une personne est désignée par le propriétaire en SQL (tableau de bord Supabase ou migration), jamais depuis l'application. `is_platform_admin()` sert seulement à afficher l'entrée « Administration ».
2. **Vue d'ensemble faite de comptages** (`admin_overview()`) : comptes (total, nouveaux sur 30 jours), espaces actifs par type et archivés, audits terminés (total, 30 jours) et inachevés depuis plus d'un jour, plans et tâches, modèles d'IA et quotas du jour, issues des appels d'IA sur 30 jours, **erreurs** (IA en erreur, délai ou réponse invalide ; suppressions en échec ou en attente ; événements de sécurité par type), **versions** (réglages publiés ; versions du moteur et du référentiel des audits des 30 derniers jours, pour repérer les applications à mettre à jour), **fonctions** (drapeaux). **Aucune identité, aucun contenu, aucun détail de journal.**
3. **Réglages validés et journalisés** (`security_logs`, événement et valeurs seulement) : fonction activée ou désactivée (`admin_set_feature_flag`) ; quota quotidien d'un modèle d'IA (0 à 100 000, 0 = aucun appel) et activation (`admin_set_ai_model`) — un modèle n'agit que si sa clé est configurée côté serveur, et le quota borne l'usage à l'offre gratuite ; versions des applications (`admin_set_versions`, `android_min`, `android_latest`, `web_min` au format X.Y.Z), publiées dans `app_settings` (lisibles par les applications pour inviter à se mettre à jour).
4. Toutes les fonctions vérifient la désignation (`42501` sinon) ; anonymes refusés.

## Conséquences

- Migration additive `20261202170000_administration.sql` ; tests pgTAP `016-administration.test.sql` (24 assertions) : refus pour une personne non désignée et sans connexion, aucune auto-désignation, liste des administrateurs invisible, contenu de la vue d'ensemble et absence de donnée personnelle, réglages validés (drapeau inconnu, quota négatif, version mal formée, clé inconnue), versions lisibles par les applications, journalisation.
- **Action du propriétaire** : désigner son compte (`insert into public.platform_admins (user_id) select id from auth.users where email = '…';`), ou indiquer l'adresse à utiliser.
- **Page Web « Administration »** (`/admin`, chargée à la demande ; entrée de navigation affichée seulement pour une personne désignée, « Accès réservé » sinon ; pas d'équivalent Android, 05-ux-design le place sur le Web) : vue d'ensemble, quotas de l'IA (activation et quota quotidien par modèle, entier de 0 à 100 000, mention des modèles dont le fournisseur réutilise les données), erreurs, versions (moteurs des audits récents ; versions publiées, X.Y.Z, vide = non publiée), fonctions (bascule immédiate). Tests : accès réservé, entrée de navigation, contenu, accessibilité, réglages validés, erreur puis reprise, refus du serveur.
- À suivre : utilisation des drapeaux et des versions par les applications (invitation à mettre à jour).
