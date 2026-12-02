# ADR-0046 — Publication des pré-versions Android : lancée par le workflow, tag créé par GitHub Actions

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : phase 13. Les secrets de signature sont en place et une compilation signée a été vérifiée (certificat de release attendu, 43,7 Mo). La session de Claude peut envoyer des branches et lancer des workflows, mais la création d'un tag lui est refusée (proxy, HTTP 403). Options présentées au propriétaire : (A) il crée chaque version dans l'interface GitHub ; (B) le workflow `android-release` crée lui-même le tag et la pré-version lors d'un lancement manuel. **Choix du propriétaire (2026-12-02) : B.**

## Décision

1. **Trois façons de lancer `android-release`** :
   - tag `vX.Y.Z[-suffixe]` poussé ou créé dans l'interface GitHub → publication (inchangé) ;
   - lancement manuel depuis `main` avec une **version de pré-version** (`0.1.0-alpha.2`) → compilation, puis création du tag sur le commit compilé et de la pré-version ;
   - lancement manuel sans version → compilation signée et vérifiée, sans publication.
2. **Garde-fous du lancement manuel** : depuis `main` seulement ; forme `X.Y.Z-suffixe` obligatoire (jamais de version finale par ce chemin) ; `X.Y.Z` égal à la version de `pubspec.yaml` ; refus si le tag existe déjà (une version publiée n'est jamais remplacée) ; la saisie passe par une variable d'environnement et une expression régulière, jamais interpolée dans le script.
3. **Contrôles inchangés avant toute publication** : quatre secrets présents, tests Android, compilation release, certificat vérifié par `apksigner` (empreinte publique consignée dans le workflow), sommes de contrôle, clé supprimée du runner ; release marquée pré-version, notes en français.
4. Le tag est créé par GitHub Actions (jeton du workflow, droit `contents: write` du seul job de publication) ; il ne relance pas le workflow.

## Conséquences

- Claude publie les APK de test sans intervention du propriétaire, dans les limites ci-dessus ; le propriétaire peut faire de même depuis l'onglet Actions (« Run workflow », champ version).
- Les versions finales (`v1.0.0`, phase 15) restent une décision du propriétaire : elles passent par un tag qu'il crée.
- Numéro de version Android = numéro d'exécution du workflow, toujours croissant : chaque APK s'installe par-dessus le précédent.
