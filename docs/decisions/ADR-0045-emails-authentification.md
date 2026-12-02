# ADR-0045 — E-mails d'authentification : SMTP Brevo réglé hors dépôt, modèles français versionnés

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : phase 9. Le service d'envoi intégré de Supabase est limité à 2 e-mails par heure et réservé aux essais ; l'inscription (confirmation), le mot de passe oublié et le changement d'adresse (ADR-0017, ADR-0018) en dépendent. Options présentées au propriétaire : Brevo, Resend, autres offres gratuites. **Choix du propriétaire (2026-12-02) : Brevo**, offre gratuite.

## Décision

1. **Envoi** : SMTP Brevo (`smtp-relay.brevo.com`, port 587), saisi par le propriétaire dans le tableau de bord Supabase (Authentication → SMTP), expéditeur « Stratéo ». La clé SMTP est un secret : **elle n'est jamais dans le dépôt** ; le bloc `auth.email.smtp` de `supabase/config.jsonc` reste commenté, donc `config push` ne le touche pas.
2. **Garde-fou du déploiement** : le workflow `supabase-config` refuse d'appliquer une différence qui **modifierait** le SMTP ; les lignes « remote-only » (réglées seulement dans le tableau de bord) sont admises.
3. **Quota** : `rate_limit.email_sent` = 30 par heure dans le dépôt, valeur du projet distant depuis l'activation du SMTP ; un push ne le rabaisse jamais (vérifié par test).
4. **Modèles** : les six messages (confirmation, nouveau mot de passe, changement d'adresse, lien de connexion, invitation, code de vérification) sont en français, versionnés dans `supabase/templates/` et appliqués par `supabase-config`. HTML autonome : aucune image, police ni script externes, couleurs de `design/tokens.json`, lien unique `{{ .ConfirmationURL }}` fourni par Supabase (le parcours PKCE ne change pas), durée d'expiration annoncée égale à `otp_expiry` (une heure), consigne « ignorez ce message » et rappel que Stratéo ne demande jamais de mot de passe par e-mail.

## Conséquences

- Tests : `scripts/check-auth-emails.test.mjs` (CI `database-tests`) vérifie modèles déclarés et présents, langue, variables, absence de ressource externe, couleurs, durée, SMTP absent du dépôt et quota ; `supabase start` en CI charge les modèles.
- Limites de l'offre gratuite Brevo à surveiller (300 e-mails par jour à la date du choix). Sans domaine à soi, l'adresse d'expéditeur gratuite peut être réécrite par Brevo et les messages risquent davantage le dossier « indésirables » : un domaine vérifié (SPF, DKIM) améliorera la délivrabilité à la mise en ligne (phase 14).
- Aucune activation payante : un dépassement de quota bloque l'envoi au lieu de le facturer.
