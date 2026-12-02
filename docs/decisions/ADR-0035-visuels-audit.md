# ADR-0035 — Visuels publiés et kit de marque dans l'audit Core

- Statut : Acceptée (Web et Android)
- Date : 2026-12-02
- Contexte : critère d'acceptation « importer image/CSV/XLSX/PDF textuel » ; 01-produit (« Audit : complet, profil, visuel… ») ; le moteur d'audit accepte déjà des images mesurées (`ImageData` : part proche des couleurs de marque, écrêtage, formats des plateformes) et un contexte de marque (`BrandData` : nom, couleurs, polices), qui alimentent VISUAL_001, VISUAL_003, VISUAL_009 et PROFILE_001 (nom conforme à la marque). La saisie ne les proposait pas : le type « Visuel » était masqué.

## Décision

1. **Type d'audit « Visuel »** proposé ; une section « Visuels publiés » apparaît pour les types dont le périmètre comprend la dimension visuelle (complet, visuel, prospect).
2. **Analyse sur l'appareil** : chaque image (20 au plus) est décodée localement et mesurée par le moteur visuel avec les couleurs du kit de marque de l'espace (ADR-0033). **Ni le fichier ni ses pixels ne sont envoyés ni conservés** : l'audit garde le nom, les dimensions et l'empreinte SHA-256 (dans la provenance, tronquée), et les seules mesures utiles (part proche des couleurs de marque, écrêtage, formats et taille recommandée par plateforme). Doublons (même empreinte) et fichiers illisibles signalés sans bloquer les autres.
3. **Source de preuve « capture d'écran »** (fiabilité conventionnelle 0,80) par prudence : rien ne garantit que le fichier fourni est le visuel publié tel quel. L'utilisateur est invité à fournir les fichiers d'origine (formats et tailles mesurés sur une capture ne sont pas fiables).
4. **Kit de marque dans l'audit** : nom de l'espace, couleurs et polices **seulement si elles sont renseignées**. Une liste vide n'est pas une absence constatée (sinon VISUAL_001 et la définition des polices seraient notés 0 à tort) : elle reste N/D. Source « saisie », provenance « Kit de marque de l'espace ».
5. Un audit peut ne contenir que des visuels.

## Conséquences

- Tests : conversion (mesures, source, provenance sans empreinte complète, kit partiel, visuels hors périmètre ignorés, audit fait de visuels seuls) et notation réelle (VISUAL_009 = 100, VISUAL_001 = 75, VISUAL_003 notés) ; parcours (type Visuel, deux fichiers dont un illisible, aperçu des mesures, vérification, enregistrement avec les provenances), accessibilité.
- Android à parité : sélection d'un visuel à la fois par le sélecteur du système (sans permission de stockage), décodage dans un isolat (`image`), empreinte SHA-256 (`crypto`), mêmes libellés, mêmes provenances et mêmes règles (kit partiel, visuels hors périmètre ignorés, audit fait de visuels seuls). Tests Android : conversion et notation réelle identiques au Web, parcours (type Visuel, doublon et fichier illisible signalés, mesures, vérification, enregistrement avec les provenances), retrait d'un visuel et cohérence N/D sans couleurs de marque.
- Zones de texte des visuels (contraste, VISUAL_007) : ADR-0043. À suivre : OCR des captures.
