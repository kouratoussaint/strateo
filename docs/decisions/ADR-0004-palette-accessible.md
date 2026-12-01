# ADR-0004 — Rôles sémantiques et variantes accessibles

**Statut** : Acceptée · 2026-12-01

## Contexte
Plusieurs paires de la palette officielle échouent au contraste WCAG AA pour le texte (blanc/menthe 1,65 ; violet/surface sombre 2,91 ; erreur/fond clair 3,88 ; secondaire/fond clair 4,40…). Les planches emploient aussi des rôles contradictoires.

## Décision
Palette officielle **inchangée**. Ajout dans `design/tokens.json` :
- `semantic` : violet = action primaire (texte blanc 5,82:1), bleu nuit = marque/texte, menthe/jaune/bleu = remplissages portant du texte bleu nuit (≥ 5,8:1).
- `accessible.light|dark` : variantes de même teinte réservées au texte, toutes ≥ 4,5:1 sur fond et surface du thème ; bordures de champs ≥ 3:1.

- Mise à jour (phase 7) : le test automatisé a révélé que le blanc sur le rouge officiel #DC4455 n'atteint que 4,2:1. Le rôle `errorFill` (boutons « danger », badges d'échec) utilise donc #D5283B (5,0:1) ; #DC4455 reste la couleur officielle pour icônes, bordures et graphiques.

## Conséquences
L'identité visuelle est préservée ; l'accessibilité AA est atteignable. Toute nouvelle paire texte/fond doit passer le test de contraste automatisé (phase 7).
