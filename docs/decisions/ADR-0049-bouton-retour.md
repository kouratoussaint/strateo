# ADR-0049 — Bouton Retour : écran ou étape d'avant, sinon écran parent ; l'application ne se ferme qu'à l'accueil

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : le propriétaire demande de régler le fonctionnement du bouton Retour (2026-12-02). Constats sur la pré-version 0.1.0-alpha.3 :
  - Android : le bouton Retour du téléphone fermait l'application depuis tout onglet autre que l'accueil, et depuis un écran ouvert sans écran derrière lui (onglet, lien, suppression) ; la flèche de l'en-tête menait à l'onglet parent, pas à la fiche de l'espace pour une création d'audit ;
  - assistant « Nouvel audit » (Web et Android) : le bouton Retour du téléphone ou du navigateur quittait l'assistant au lieu de revenir à l'étape précédente ; sur le Web, il quittait même la page et la saisie était perdue ;
  - après un audit automatique (ADR-0048), « Retour » à la vérification menait à la saisie détaillée et non à la recherche ; revenir à la recherche effaçait les résultats.

## Décision

1. **Android, coque de l'application** : le bouton Retour du téléphone et la flèche de l'en-tête suivent le même chemin. D'abord l'écran ouvert juste avant (pile de navigation) et l'étape précédente d'un assistant ; s'il n'y en a pas, l'**écran parent** : création d'audit → fiche de l'espace → onglet Clients (mode SMM ou agence) ou Accueil ; audit → Audits ; aide → Profil ; autres onglets et notifications → Accueil. Seul l'accueil laisse le système fermer l'application, comme ailleurs sur Android. Fonction pure `parentLocation`, testée.
2. **Mise en œuvre Android** : `PopScope` dans la coque (refuse la fermeture hors de l'accueil et ouvre l'écran parent) et dans l'assistant (refuse tant qu'une étape précédente existe). Ce mécanisme indique au système, à chaque écran, si l'application gère le retour : il reste valable avec le retour prédictif d'Android 16 (cible API 36), où l'ancien rappel du bouton n'est plus appelé.
3. **Assistant « Nouvel audit »** : historique des étapes affichées. « Retour » à l'écran, la flèche de l'en-tête et le bouton Retour du téléphone ramènent à l'étape affichée juste avant, saisie conservée ; depuis la première étape, ils quittent l'assistant. Chaque étape s'affiche depuis son début.
4. **Web** : chaque étape est une entrée de l'historique du navigateur (`history.pushState`, sans changer l'adresse) : les boutons Précédent et Suivant du navigateur passent d'une étape à l'autre sans perte de saisie. Le résultat de l'analyse fait partie de l'assistant (étape 4). Après l'enregistrement, les étapes sont retirées de l'historique et la page de l'audit remplace l'assistant : Précédent ne rouvre pas un audit déjà enregistré.
5. **Résultat jamais périmé** : un résultat n'est réaffiché que pour les données analysées. Sur le Web, toute modification l'écarte (la vérification revient à sa place) ; sur Android, « Modifier les données » l'écarte et le retour ramène à la vérification, une seule fois.
6. **Audit automatique** : après la lecture d'un profil, « Retour » ramène à la recherche, saisie et résultats conservés (choisir un autre profil sans relancer la recherche ni consommer de quota) ; un nouveau bouton « Compléter la saisie » ouvre la saisie détaillée pré-remplie.

## Conséquences

- Tests : Web, Précédent et Suivant du navigateur entre les étapes (saisie conservée), retour au résultat, historique nettoyé après l'enregistrement, recherche retrouvée après un audit automatique ; Android, `parentLocation`, retour depuis les onglets, écrans empilés et flèche de l'en-tête, assistant (étapes, résultat écarté, sortie vers la fiche puis l'accueil) ouvert depuis la fiche ou directement, recherche retrouvée.
- Les formulaires hors assistant gardent le comportement standard (le retour quitte l'écran) ; un avertissement avant de quitter une saisie non enregistrée pourra être ajouté si le besoin apparaît.
