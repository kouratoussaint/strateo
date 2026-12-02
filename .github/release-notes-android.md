**Pré-version de test** de l'application Android Stratéo, signée avec la clé de release du projet. Elle n'est pas distribuée sur le Play Store.

## Installer

1. Sur un téléphone **Android 8.0 ou plus récent**, téléchargez le fichier `strateo-….apk` ci-dessous.
2. Ouvrez-le depuis les téléchargements. Android demande d'autoriser l'installation depuis cette source (navigateur ou Fichiers) : acceptez pour cette fois.
3. Lancez Stratéo, créez un compte et confirmez votre adresse avec le lien reçu par e-mail : il rouvre l'application.

Une version suivante s'installe par-dessus celle-ci, sans perdre vos données.

## Vérifier le fichier (facultatif)

- Somme de contrôle : `SHA256SUMS.txt`, à comparer avec `sha256sum strateo-….apk`.
- Certificat de signature (SHA-256) : `66:4C:60:2F:71:3B:8B:22:8A:3F:2E:31:A3:67:2D:68:2E:91:E4:92:70:6A:63:44:06:10:6D:EF:87:7D:83:88`. La publication est refusée si l'APK porte un autre certificat.

## À savoir

- **Mode Core** : l'analyse se fait sur le téléphone, sans IA (l'IA est désactivée).
- La lecture du texte des captures (OCR) est faite sur le téléphone : l'image n'est envoyée nulle part.
- Version de test : signalez tout problème dans les [issues du dépôt](https://github.com/kouratoussaint/strateo/issues) en précisant le modèle du téléphone et la version d'Android.
