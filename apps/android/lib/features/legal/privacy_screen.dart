import 'package:material_ui/material_ui.dart';

import '../../design/tokens.g.dart';

/// Règles de confidentialité de la version de test : uniquement ce que l'application fait réellement
/// (même contenu que la page Web). Une version validée juridiquement est requise avant la bêta publique.
class PrivacyScreen extends StatelessWidget {
  const PrivacyScreen({super.key});

  static const sections = [
    (
      'Données de votre compte',
      'Adresse e-mail, nom affiché et préférences. Le mot de passe est géré par le service d’authentification et '
          'n’est jamais stocké en clair.',
    ),
    (
      'Réseaux sociaux',
      'Stratéo ne vous demande jamais le mot de passe d’un réseau social. Les audits reposent sur les données que vous '
          'saisissez ou importez, et sur l’adresse publique d’un profil.',
    ),
    (
      'Hébergement et isolation',
      'Les données sont enregistrées dans une base PostgreSQL hébergée par Supabase, dans l’Union européenne. Chaque '
          'espace (entreprise, créateur, client ou prospect) est isolé : seules les personnes qui en sont membres '
          'peuvent y accéder. Les logos que vous ajoutez (kit de marque d’un espace, logo de vos rapports) sont réduits '
          'et nettoyés sur votre appareil avant l’envoi (métadonnées supprimées, dont une éventuelle position), puis '
          'supprimés avec l’espace ou le compte.',
    ),
    (
      'Intelligence artificielle',
      'L’analyse repose par défaut sur le moteur Stratéo Core, qui fonctionne sans service d’IA externe. Aucune '
          'donnée n’est transmise à un fournisseur d’IA sans votre consentement explicite.',
    ),
    (
      'Recherche d’un profil',
      'Quand vous recherchez un profil YouTube, votre recherche (ou l’identifiant de la chaîne choisie) passe par le '
          'serveur de Stratéo, qui interroge l’API officielle de YouTube (Google) avec la clé de Stratéo ; aucun mot de '
          'passe n’est transmis. Seules des données publiques sont lues ; rien n’est conservé en dehors de l’audit que vous '
          'enregistrez. Un compteur quotidien de recherches est tenu par compte, sans le texte des recherches.',
    ),
    (
      'Images et documents importés',
      'Les visuels, PDF et captures d’écran que vous importez dans un audit sont lus sur votre appareil. Le texte d’une '
          'capture ou des pages d’un PDF scanné est reconnu localement (Tesseract) ; ni l’image ni son texte ne sont envoyés : seuls les textes que vous '
          'retenez et vérifiez, les mesures et l’empreinte du fichier sont enregistrés avec l’audit.',
    ),
    (
      'Stockage sur cet appareil',
      'Votre session de connexion est conservée dans le stockage chiffré d’Android, vos préférences (thème, confort) '
          'dans les préférences de l’application. La déconnexion supprime la session de cet appareil. Pour relire sans '
          'réseau ce que vous avez déjà consulté (profil, espaces, audits, plans d’action), une copie de ces données est '
          'gardée dans le dossier privé de l’application sept jours au plus et supprimée à la déconnexion. Un audit '
          'enregistré hors connexion reste sur cet appareil jusqu’à son envoi ou son abandon.',
    ),
    (
      'Résultats et recommandations',
      'Le Stratéo Score et les recommandations sont calculés à partir des données disponibles, avec leurs preuves et '
          'leurs limites. Ils ne garantissent ni ventes ni résultats.',
    ),
  ];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Confidentialité')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(StSpace.screenMargin),
          children: [
            Semantics(
              header: true,
              child: Text('Confidentialité et utilisation', style: theme.textTheme.headlineLarge),
            ),
            const SizedBox(height: 8),
            Text(
              'Version de test. Ce texte décrit le fonctionnement actuel de l’application.',
              style: theme.textTheme.bodyMedium,
            ),
            for (final (title, body) in sections) ...[
              const SizedBox(height: 20),
              Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
              const SizedBox(height: 6),
              Text(body, style: theme.textTheme.bodyLarge),
            ],
          ],
        ),
      ),
    );
  }
}
