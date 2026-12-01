# ADR-0018 — Authentification et navigation de l'application Android

**Statut** : Acceptée · 2026-12-01 · phase 9 · complète ADR-0017

## Contexte
L'application Android doit offrir les mêmes parcours d'accès que le Web (ADR-0017) avec les contraintes du mobile : liens reçus par e-mail qui rouvrent l'application, stockage sûr de la session, navigation déclarative.

## Décision
1. **supabase_flutter, flux PKCE** ; les liens d'authentification reviennent par `com.strateo.app://login-callback` (filtre d'intention dans `AndroidManifest.xml`, URL autorisée dans `supabase/config.jsonc` et sur le projet distant). supabase_flutter échange le code ; un lien de réinitialisation déclenche l'écran « Nouveau mot de passe » ; un lien expiré ou ouvert sur un autre appareil affiche un message sur l'écran de connexion.
2. **Session et vérificateur PKCE dans le stockage chiffré d'Android** (`flutter_secure_storage`, Keystore) plutôt qu'en préférences en clair. La préférence de thème (non sensible) est dans les préférences partagées.
3. **Mêmes règles que le Web** : configuration publique vérifiée (clé secrète refusée), politique de mot de passe, catégories d'erreurs et messages, réponses neutres (pas d'énumération), déconnexion locale même hors réseau. Les tests unitaires vérifient ces règles sur les mêmes cas que le Web.
4. **Riverpod 3** pour les services injectés, l'état de session et le profil (le profil dépend de l'utilisateur : il est vidé à la déconnexion) ; **nouvelles tentatives automatiques désactivées** (les erreurs sont présentées avec « Réessayer »). **go_router** avec une règle de redirection pure et testée.
5. **Configuration au build** : `--dart-define-from-file=../../config/supabase.public.json` (CI et publication) ; sans valeur, écran « Configuration requise ».
6. **Coque** : en-tête (symbole validé, profil), barre de navigation inférieure avec seulement les modules livrés (Accueil, Profil).

## Conséquences
- Un lien de confirmation ouvert sur un ordinateur ne peut pas rouvrir l'application : l'utilisateur doit l'ouvrir sur le téléphone (message explicite). Quand le Web sera déployé (phase 14), les liens pourront pointer vers une page Web capable de rediriger vers l'application.
- La signature de l'APK et les tests sur appareil réel restent en phase 13.
