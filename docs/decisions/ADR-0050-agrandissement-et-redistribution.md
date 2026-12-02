# ADR-0050 — Texte agrandi à 200 % (Android) et zoom 200 % / largeur 320 px (Web) vérifiés sur tous les écrans

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : fin de la phase 10. Les écrans Audits et Conseils étaient vérifiés avec un texte agrandi à 200 % sur Android (ADR-0041) ; les écrans plus anciens ne l'étaient pas. Sur le Web, jsdom ne calcule aucune mise en page : la redistribution (WCAG 1.4.10, contenu lisible à 320 px de large sans défilement horizontal) n'était pas vérifiable par les tests existants.

## Décision

1. **Android, texte agrandi à 200 % (WCAG 1.4.4)** : test `text_scale_test.dart` sur un petit téléphone (360 × 740 dp, facteur 2, linéaire : plus strict que l'agrandissement non linéaire d'Android 14). Chaque écran est parcouru jusqu'en bas, chaque zone défilante comprise ; tout débordement signalé par le moteur de rendu fait échouer le test. Écrans : accès (connexion, inscription, mot de passe), confidentialité, premier accueil, accueil, Audits, Conseils, Outils (4 onglets), Profil, Aide, Notifications, Clients et son formulaire, fiche d'espace (entreprise et client, avec objectifs, profils, kit de marque, erreurs de saisie affichées), audit enregistré et plan d'action, assistant d'audit (4 étapes) puis audit enregistré. Données réalistes : noms longs, @nom et adresse longs.
2. **Web, vrai navigateur** : banc d'essai `reflow/index.html` (l'application complète avec les doubles de test, à l'adresse et dans la situation demandées), servi par le serveur de développement seulement, absent du build de production. Test Playwright (`@playwright/test` 1.65.2, Apache-2.0, gratuit) dans Chromium à **320 px** (zoom 400 %) et **640 px** (zoom 200 % sur un écran de 1280 px) : aucun élément ni texte hors de la largeur (hors cadres défilants admis par la norme, textes réservés aux lecteurs d'écran), aucun défilement horizontal de la page, aucune erreur JavaScript ; 19 écrans ou situations, dont les déconnectés, le premier accueil, l'administration, le plan d'action et les quatre étapes de l'assistant. Étape du job `web-ci` (Chromium installé par Playwright).
3. **Corrections** trouvées par ces tests :
   - Web : grilles réactives sans colonne de base (`grid sm:grid-cols-N`) : leur colonne implicite ne rétrécissait pas sous la largeur naturelle d'un champ de date ou de liste ; colonne de base `grid-cols-1` ajoutée (31 grilles). Gabarit des écrans d'accès (grille centrée) : même correction. `fieldset` : largeur minimale du navigateur annulée. Adresses, @noms et mots longs : `overflow-wrap: break-word` sur toute la page. Barre inférieure du mobile : entrées rétrécissables et libellé court « Admin » pour la sixième entrée des administrateurs (le libellé complet reste dans la barre latérale).
   - Android : échéance d'un objectif (le bouton passe sous le texte au lieu de l'écraser) ; liste « État » d'un objectif élargie (`isExpanded`), comme les autres listes.

## Conséquences

- Tests : Android 18 nouveaux tests de parcours à 200 % ; Web 38 vérifications dans Chromium (19 écrans × 2 largeurs) et le libellé court de la barre inférieure vérifié dans les tests unitaires.
- Tout nouvel écran s'ajoute à ces deux listes. Le banc d'essai Web ne contacte jamais le projet distant.
- En local, `REFLOW_CHROME` peut désigner un Chrome déjà installé (`pnpm --filter @strateo/web test:reflow`).
