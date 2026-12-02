# ADR-0051 — Mouvement aux durées des tokens, réduction du mouvement partout, sons restants (phase 11)

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : phase 11 (PLAN.md) : « durées des tokens, réduction du mouvement, 8 sons (désactivés par défaut, volume), haptiques facultatives ; tests des préférences système ». 05-ux-design : ease-out, déplacement 8 dp ; onglet 180, navigation 250, modale 220, appui 100 (97 %), score 800, graphique 500, confirmation 250, fin d'audit 400, thème 220, splash 700 sans délai artificiel ; respect de la réduction du mouvement ; pas de flash, de boucle ni de son obligatoire. ADR-0028 avait posé les préférences (sons désactivés par défaut, volume, animations réduites, vibrations légères) ; les tokens appui, thème et score étaient déjà appliqués, les autres non.

## Décision

1. **Une seule source de durées** : `design/tokens.json`. Web : variables CSS `--st-motion-*`, remises à 0 par `prefers-reduced-motion` et par le réglage « Animations réduites » (`data-motion="reduce"`) ; les animations lancées par le code lisent la durée effective dans ces variables (`motionMs`), donc respectent les deux réglages sans test séparé. Android : `StMotion` et `stDuration`, nulle si `MediaQuery.disableAnimations` (réglage système, ou imposé par le réglage de l'application).
2. **Transitions de page** : onglet → onglet, fondu de 180 ms (`tab`) ; vers un sous-écran (fiche, audit, notifications, aide, écrans d'accès), fondu et montée de 8 dp en 250 ms (`navigation`). Web : Web Animations API sur le contenu de la page ; Android : `CustomTransitionPage` (go_router). Mouvement réduit : aucun effet visible.
3. **Apparitions** : message de confirmation (succès) en 250 ms (`success`) ; résultat de l'analyse en fin d'audit en 400 ms (`audit_complete`) ; barre d'avancement du plan remplie en 500 ms (`chart`), puis à chaque changement. Web : barre `progressbar` accessible (valeur annoncée en texte) au lieu de `<progress>`, que le CSS ne sait pas animer. Thème : 220 ms, immédiat si le mouvement est réduit (Android compris).
4. **Indicateurs de chargement** : rotation continue remplacée par un symbole fixe quand le mouvement est réduit (Web et Android), y compris l'écran des notifications Android, qui utilisait un indicateur non conforme.
5. **Tokens sans usage actuel** : `modal` (aucune fenêtre modale propre à Stratéo ; le calendrier Android est celui du système), `shared` (aucune transition d'élément partagé), `splash` (écran de lancement natif Android, retiré dès la première image, sans délai artificiel ; pas d'écran de lancement Web). Ils restent dans les tokens pour les modules à venir.
6. **Sons restants** (tous soumis à l'activation des sons, désactivés par défaut, au volume choisi) : `notification` quand le nombre de notifications non lues augmente pendant l'utilisation (pas au premier compte) ; `offline` à la perte du réseau, une fois par coupure ; `startup` à l'ouverture de l'application Android (pas sur le Web : le navigateur refuse le son avant une interaction) ; `tap` à chaque appui sur un bouton, seulement avec une option supplémentaire « Son à chaque appui sur un bouton », désactivée par défaut. Ces sons ne vibrent pas. Sur le Web, un son refusé par le navigateur (aucune interaction encore) est ignoré.
7. **Vibrations** : inchangées (légères, facultatives, double impulsion en fin d'audit, jamais répétées).

## Conséquences

- Tests : Web, durées mesurées dans Chromium (onglet 180 ms, sous-écran 250 ms, plan 500 ms, confirmation 250 ms, fin d'audit 400 ms) et aucune animation avec la réduction du système ou du réglage (Playwright) ; décisions de mouvement, sons des appuis, des notifications et du réseau, préférences (jsdom). Android : transitions mesurées image par image, réduction du système (`disableAnimations`) et du réglage, apparitions, sons d'ouverture, de notification, de réseau et des appuis.
- Préférences enregistrées avant cette version : option des appuis absente, donc désactivée.
