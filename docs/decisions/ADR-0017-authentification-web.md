# ADR-0017 — Authentification et navigation de l'application Web

**Statut** : Acceptée · 2026-12-01 · phase 9

## Contexte
Le module Auth de la V1 (docs/specifications/01-produit.md) : e-mail, mot de passe, confirmation, récupération ; Google seulement s'il est configuré. Les clients n'ont que l'URL du projet et la clé « publishable » (ADR-0008). Les liens envoyés par e-mail doivent être sûrs et ne pas révéler l'existence d'un compte.

## Décision
1. **Supabase Auth, flux PKCE** (`flowType: 'pkce'`), session persistée par supabase-js dans le stockage du navigateur et rafraîchie automatiquement. Le code reçu par e-mail est **échangé explicitement** par les pages de retour (`/auth/confirmation`, `/reinitialiser`), une seule fois (mémorisation contre le double rendu du mode strict), puis retiré de l'adresse. Un lien ouvert dans un autre navigateur donne un message dédié.
2. **Configuration vérifiée au démarrage** : URL HTTPS (HTTP seulement pour la pile locale), sans chemin ni paramètre ; clé `sb_publishable_…` ou ancienne clé `anon`. Toute clé secrète (`sb_secret_…`, JWT `service_role`) est refusée avant la création du client ; la CI échoue si une clé secrète apparaît dans le build. Les builds prennent par défaut la configuration publique de `config/supabase.public.json` ; les tests n'utilisent jamais le projet distant (services injectés, doubles en mémoire).
3. **Pas d'énumération des comptes** : inscription et demande de réinitialisation renvoient la même réponse, que l'adresse ait un compte ou non. Les erreurs du fournisseur sont traduites en catégories avec des messages français ; aucun code technique n'est affiché.
4. **Mot de passe** : mêmes règles que le serveur (`supabase/config.jsonc` : 10 caractères, minuscule, majuscule et chiffre ASCII, 72 octets au plus), affichées pendant la saisie ; le serveur reste juge.
5. **Navigation** : React Router (mode déclaratif) avec des chemins (`/connexion`, `/inscription`, `/mot-de-passe-oublie`, `/profil`…), les anciennes adresses `#/…` sont redirigées. Les pages connectées sont derrière une garde qui mémorise la page demandée (`?suite=`, chemins internes uniquement : pas de redirection ouverte). Cloudflare Pages sert `index.html` pour toutes les routes (application monopage).
6. **Seuls les modules livrés apparaissent** dans la navigation (Accueil, Profil pour l'instant) ; les entrées Audits, Clients, Conseils et Outils arrivent avec leurs modules.
7. **Données serveur** via TanStack Query ; le cache est vidé à chaque déconnexion (aucune donnée d'un compte visible par le suivant). La déconnexion est locale et aboutit même sans réseau.

## Conséquences
- URL de redirection à autoriser dans Supabase Auth : `…/auth/confirmation` et `…/reinitialiser` pour chaque origine (motifs `/**`), dont l'adresse de production quand elle existera (phase 14).
- Tant que le SMTP personnalisé n'est pas configuré, le service d'envoi intégré de Supabase n'écrit qu'aux adresses de l'équipe du projet : les autres inscriptions reçoivent un message explicite.
- Le paquet JavaScript passe à environ 177 Ko compressés (supabase-js, routeur, TanStack Query) ; découpage et mesures en phase 12.
- La page de confidentialité ne décrit que le fonctionnement réel ; une version validée juridiquement est nécessaire avant la bêta publique.
