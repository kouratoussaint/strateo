# ADR-0028 — Préférences de confort : animations, sons et vibrations

- Statut : Acceptée
- Date : 2026-12-02
- Contexte : 05-ux-design (« pas de son obligatoire ; sons WAV fournis, désactivés par défaut, volume réglable, respecter silencieux et préférences système ; Web lecture après interaction ; haptiques Android légers et facultatifs, double confirmation en fin d'audit, pas de vibration répétée ; respect de la réduction du mouvement ») ; critère d'acceptation « animations et sons réglables ».

## Décision

1. **Préférences propres à l'appareil**, sans donnée envoyée : sons (désactivés par défaut), volume (60 % par défaut), animations (« selon l'appareil » par défaut ou « réduites »), et sur Android vibrations légères (activées par défaut, désactivables). Web : `localStorage`, lecture tolérante (valeur illisible → défaut) ; Android : même stockage local que le thème.
2. **Animations** : le réglage système reste toujours respecté ; « réduites » l'impose en plus. Web : attribut `data-motion="reduce"` sur le document — les tokens de mouvement passent à 0 ms (bloc généré par `generate-tokens.mjs`, comme pour `prefers-reduced-motion`) et les animations restantes sont neutralisées. Android : `MediaQuery.disableAnimations` forcé, déjà lu par tous les composants.
3. **Sons** : fichiers WAV du kit (`design/audio`, 335 Ko au total) copiés tels quels (Web : `/sounds/`, chargés seulement à la première lecture ; Android : assets). Joués uniquement en réponse à une action de l'utilisateur et seulement si activés : fin d'audit (`audit_complete`), rapport prêt (`report_ready`), plan créé, tâche terminée, export réussi (`success`), échec du rapport (`warning`). Un son bloqué par le navigateur est ignoré sans erreur. Android : `audioplayers` 6.8.1 (MIT), contexte audio « sonorisation », qui suit le mode silencieux du téléphone.
4. **Vibrations (Android)** : `HapticFeedback` de Flutter (aucune dépendance, suit le réglage système) — double impulsion légère en fin d'audit, impulsion légère pour les autres confirmations ; jamais de vibration répétée.

## Conséquences

- Aucun son au démarrage ni sur les simples appuis : les sons `startup`, `tap`, `notification` et `offline` sont disponibles pour les modules à venir (notifications, hors connexion) sans être imposés.
- Tests : lecteur de sons injecté (aucune lecture réelle en test), préférences mémorisées, sons joués seulement si activés.
