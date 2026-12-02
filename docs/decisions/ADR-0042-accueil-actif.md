# ADR-0042 — Accueil actif : tâches à échéance, conseils prioritaires, dernier audit de chaque espace

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : phase 10, écran « accueil vide/actif » de `05-ux-design.md`. Les planches montrent des tableaux de bord chiffrés fictifs (score, progression, compteurs) qui ne doivent jamais être reproduits (`00-audit-kit.md`, N4). L'accueil ne listait que les espaces.

## Décision

1. **À faire** : tâches à faire ou en cours des plans d'action des espaces actifs, échéance la plus proche d'abord (sans échéance en dernier), **5 au plus** (20 lues) ; échéance affichée « En retard » seulement à partir du lendemain (les échéances sont à midi UTC, ADR-0023), « aujourd'hui » ou date ; chaque tâche ouvre l'audit de son plan. Section absente s'il n'y a aucune tâche ouverte.
2. **Conseils prioritaires** : 3 au plus, tirés des conseils de la page Conseils (ADR-0041) encore **pas retenus dans un plan** et de priorité haute ou très haute ; lien vers tous les conseils. Section absente sinon.
3. **Espaces** : chaque espace actif indique son **dernier audit terminé** (score seulement s'il est publié, « partiel » signalé, type et date) ou « Aucun audit terminé ».
4. Aucun compteur agrégé ni pourcentage inventé ; une section indisponible (erreur de lecture) n'empêche pas l'affichage du reste et propose « Réessayer ».
5. Hors connexion : les tâches ouvertes sont relues sans réseau comme les autres lectures (ADR-0031) et rechargées après un changement d'état, un plan, une synchronisation ou une suppression d'audit.

## Conséquences

- Une lecture de plus à l'accueil (`action_tasks` avec l'espace et l'audit du plan, bornée à 20 lignes) ; les audits et conseils sont ceux des pages Audits et Conseils (cache partagé).
- Mêmes règles en TypeScript et en Dart (lecture des tâches, échéances) ; sur Android, l'accueil est vérifié avec un texte agrandi à 200 % ; les dates y sont écrites en toutes lettres, comme ailleurs dans l'application.
- Limite assumée : seules les 20 tâches ouvertes les plus proches de leur échéance sont considérées.
