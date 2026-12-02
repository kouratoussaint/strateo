# ADR-0020 — Portefeuille de clients et fiche d'espace

**Statut** : Acceptée · 2026-12-02 · phase 9

## Contexte
Module Espaces et Clients de la V1 (docs/specifications/01-produit.md) : portefeuille SMM, fiche, profils, notes, prospect ; secteur, objectifs, archivage. Les profils sociaux sont des URL de référence (OAuth en V2+), et aucune URL ne doit provoquer de requête serveur arbitraire (SSRF, docs/specifications/03-donnees-securite.md).

## Décision
1. **Portefeuille** (`/clients`, visible pour les modes SMM et agence) : espaces de type client ou prospect, filtre actifs/archivés, ajout par `setup_workspace` (identifiant client, sans doublon, ADR-0019).
2. **Fiche d'espace** (`/espaces/:id`) : identité (renommage), profil d'activité (secteur, pays, ville, fuseau, description, audience, contact **professionnel**, site), objectifs, profils sociaux ; conversion prospect → client (historique conservé) et archivage/réactivation réservés au propriétaire. Espace archivé : lecture seule (déjà imposé par la RLS via `can_manage`), formulaires désactivés.
3. **Profils sociaux** : adresse HTTPS appartenant au domaine officiel du réseau choisi (ou à un sous-domaine), sans identifiants ni port ; paramètres et fragments retirés (souvent du suivi). L'adresse est **seulement enregistrée**, jamais consultée par le serveur ; lien ouvert avec `noopener noreferrer nofollow`. Nom du compte déduit de l'adresse seulement quand c'est sans ambiguïté.
4. **Objectifs** : cible facultative ; vide = non chiffrée (N/D), jamais 0 ; virgule décimale acceptée.
5. Doublon (contrainte d'unicité) signalé comme tel : « Cet élément existe déjà ».
6. Pages hors du chemin critique chargées à la demande (fiche, portefeuille, premier accueil, confidentialité, Design System).

## Conséquences
- Aucune migration : les tables, contraintes et politiques de la phase 6 suffisent.
- Le brand kit (logo, palette, polices) et les notes suivront avec le stockage des fichiers.
