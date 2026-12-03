# ADR-0056 — Facebook : connexion de la Page et lecture par l'adresse, par la Graph API de Meta

- Statut : Acceptée (serveur, Web, Android)
- Date : 2026-12-03
- Contexte : le propriétaire demande « Ajoute Facebook » et choisit les deux modes : connexion de la Page, et recherche
  d'une Page par son nom. Meta impose une application Meta (gratuite) créée par le propriétaire. Sans validation de Meta
  (App Review et vérification d'entreprise), seules les Pages dont l'administrateur a un rôle sur l'application
  (administrateur, développeur, testeur) sont accessibles, dans les deux modes. La recherche par nom
  (« Pages Search API ») et la lecture des Pages des autres demandent la fonction « Page Public Content Access ».
  Depuis juin 2026, la portée (`page_impressions_unique`, `post_impressions_unique`) est retirée de l'API. Elle est
  remplacée par les vues uniques (`post_total_media_view_unique`), mesurées autrement.

## Décision

1. **Connexion de la Page** (Facebook Login for Business, configuration à jeton d'utilisateur, droits `pages_show_list`,
   `pages_read_engagement`, `read_insights`). Parcours sans stockage durable :
   1. `social-search` (`connect`) crée un état signé (HMAC, secret de l'application) : personne, identifiant de
      connexion aléatoire, origine Web autorisée ou Android, 10 minutes. Il renvoie l'adresse de la fenêtre de Facebook.
   2. Facebook renvoie le navigateur vers l'Edge Function **`facebook-callback`**. Elle n'a pas de vérification JWT,
      car c'est le navigateur qui l'appelle ; l'état signé désigne la personne. La fonction :
      - échange le code contre un jeton d'utilisateur, côté serveur ;
      - le chiffre (AES-GCM, clé dérivée du secret, données associées = identifiant de connexion) ;
      - le dépose dans `facebook_handoffs` pour **15 minutes au plus** (table réservée au serveur, durée bornée par contrainte) ;
      - renvoie le navigateur vers `/facebook-connecte` (Web). Sur Android, un simple message invite à fermer la
        page ; l'application détecte seule la connexion en interrogeant `pages`. Aucun lien profond n'est utilisé : il
        ramènerait le routeur à l'accueil et ferait perdre l'audit en cours.
   3. L'application interroge `pages`. Les Pages gérées s'affichent sans leurs jetons. Elle lit ensuite la Page choisie
      avec le jeton de cette Page (`read` avec `connection`), joint de la preuve du secret (`appsecret_proof`). Une Page
      non gérée par la personne est refusée.
   4. `disconnect` ou l'expiration suppriment la remise.

   Aucun mot de passe et aucun jeton ne quittent le serveur.
2. **Lecture par l'adresse** (`search`, puis `read` sans connexion) : adresse de la Page, `@nom` ou identifiant, lus
   avec le jeton de l'application. Le texte libre est refusé tant que Meta n'a pas validé la recherche. Sans validation,
   Meta répond « accès refusé » pour les Pages des autres : le message l'explique (`forbidden`).
3. **Données lues** :
   - profil : nom, nom d'utilisateur, catégorie, présentation, site, abonnés, couverture et photo de profil présentes ;
   - publications de la période : texte, format, réactions, commentaires, partages ;
   - **vues uniques** de chaque publication, pour la Page connectée seulement. Elles sont versées dans le champ de portée
     et nommées « vues uniques (Meta) ». Si Meta refuse la statistique, la lecture continue sans elle.

   Valeurs absentes ou invalides : N/D, jamais 0. Une seule exception : Meta omet le champ des partages quand il n'y en
   a aucun, ce qui compte alors pour 0. Les textes sont nettoyés et bornés. La pagination n'est suivie que sur
   `graph.facebook.com`.
4. **Quotas quotidiens** : `facebook_connect` (20 par personne, 500 au total), `facebook_search` (40 / 1 000),
   `facebook_read` (60 / 1 500), consommés avant l'appel. Ils sont rangés dans une table dédiée, `facebook_quotas`, et
   `consume_connector_quota` y oriente les connecteurs `facebook_*`. La migration reste purement additive : la
   contrainte des connecteurs YouTube n'est ni retirée ni redéfinie, car le contrôle des migrations destructrices
   l'interdit.
5. **Secrets** (tableau de bord Supabase, jamais dans le dépôt ni les applications) : `FACEBOOK_APP_ID`,
   `FACEBOOK_APP_SECRET`, `FACEBOOK_CONFIG_ID`. Sans eux, le service est « indisponible » et le message l'explique.
   Adresse de retour à déclarer dans l'application Meta : `https://<projet>.supabase.co/functions/v1/facebook-callback`.

## Conséquences

- Tant que Meta n'a pas validé l'application, les audits Facebook ne fonctionnent que pour les Pages dont
  l'administrateur est testeur de l'application. La validation (App Review des droits ci-dessus et de « Page Public
  Content Access », vérification de l'entreprise, politique de confidentialité et suppression des données) sera
  préparée avec le propriétaire.
- Tests : 14 tests du connecteur (adresses, lecture, vues, refus de la statistique, données publiques, pagination,
  textes hostiles, erreurs, échange du code, état signé, chiffrement) et 7 tests du parcours complet (connexion, retour,
  Pages, lecture, droits, expiration, origines). pgTAP : 11 assertions (remises réservées au serveur, durée bornée,
  quotas Facebook séparés, YouTube inchangé).
- Applications : Web, fenêtre de Facebook puis page `/facebook-connecte` ; Android, connexion ouverte dans le
  navigateur par `url_launcher` (BSD-3, équipe Flutter, déjà dépendance indirecte de supabase_flutter), sans lien de
  retour : la page de Facebook invite à revenir, l'application relit les Pages gérées toutes les 2 s pendant 10 minutes.
  Les deux lisent la période au moment de la lecture. Tests : Web, analyse des réponses, erreurs, deux parcours et page
  de retour ; Android, analyse, versement dans la saisie, dépôt, erreurs et deux parcours.
