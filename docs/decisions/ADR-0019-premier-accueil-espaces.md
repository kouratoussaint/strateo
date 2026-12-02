# ADR-0019 — Premier accueil et création idempotente des espaces

**Statut** : Acceptée · 2026-12-02 · phase 9

## Contexte
Parcours de référence (docs/specifications/01-produit.md) : créer un compte → choisir le mode (entreprise, créateur, SMM, agence simplifiée) → créer un espace (secteur, localisation, objectifs). L'espace, l'adhésion du propriétaire et le profil d'activité doivent exister ensemble ; un double clic, un réseau instable ou une reprise hors connexion ne doivent jamais créer de doublon.

## Décision
1. **Fonction SQL `setup_workspace(p_id, …)`** (sécurité définie, `search_path` vide) : crée en une transaction l'espace, l'adhésion `owner` et `business_profiles` (secteur, pays ISO, ville, fuseau IANA vérifié dans `pg_timezone_names`, FCFA par défaut). **Idempotente sur l'identifiant fourni par le client** : la même demande renvoie le même espace sans le modifier ; un identifiant appartenant à un autre utilisateur est refusé ; deux demandes simultanées convergent. Additive : `create_workspace` reste disponible.
2. **Premier accueil** obligatoire tant que `profiles.account_mode` est vide : choix du mode, puis premier espace (entreprise ou créateur : son activité ; SMM et agence : premier client ou prospect). L'espace est créé **avant** l'enregistrement du mode : en cas d'échec, la nouvelle tentative réutilise le même identifiant.
3. Pays proposés : Afrique francophone d'abord, puis quelques pays de la diaspora ; fuseau proposé selon le pays et modifiable. Secteurs lus dans le référentiel `sectors`.
4. L'accueil affiche les espaces réels (« Mon espace » ou « Mes clients ») sans aucune statistique.

## Conséquences
- Migration `20261202100000_creation_espace.sql`, 17 assertions pgTAP (idempotence, refus, isolation, anonyme).
- La même fonction servira à l'ajout de clients (portefeuille SMM) et à la file de synchronisation hors connexion.
