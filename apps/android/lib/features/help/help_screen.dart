import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../design/components.dart';

import '../../design/tokens.g.dart';

/// Aide : fonctionnement réel de Stratéo (même contenu que la page Web). Uniquement ce que l'application fait
/// aujourd'hui ; aucune fonction à venir n'y est annoncée.
class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  static const audit = [
    'Un audit porte sur un espace (votre activité, ou celle d’un client), un réseau et une période. Choisissez le type '
        'd’audit : complet, profil, visuels, textes et légendes, performances, publicité créative ou prospect.',
    'Les données viennent de vous : saisie guidée, export CSV ou Excel de vos publications ou des statistiques du '
        'compte, textes d’un PDF ou d’une capture d’écran (texte des captures et des PDF scannés reconnu sur l’appareil, à '
        'vérifier), images publiées. '
        'Stratéo ne se connecte pas à vos comptes et ne vous demande jamais le '
        'mot de passe d’un réseau social.',
    'Audit automatique (YouTube pour l’instant) : tapez le nom du profil, son @nom ou son adresse, choisissez-le parmi '
        'les résultats ; ses données publiques (profil, abonnés, vidéos de la période) sont lues par l’API officielle du '
        'réseau puis préparées pour l’audit. Un nombre masqué par le profil reste non disponible (N/D). Le nombre de '
        'recherches par jour est limité.',
    'Avant l’analyse, vous vérifiez ce qui a été lu ou saisi. L’analyse (Stratéo Core) se fait sur votre appareil, sans '
        'intelligence artificielle ; seuls les résultats sont enregistrés.',
  ];

  static const score =
      'Le score va de 0 à 100. Il résume 80 critères répartis en 8 dimensions pondérées : profil, visuel, contenu, '
      'engagement, régularité, commerce, référencement et service client. Il ne mesure que ce que vos données '
      'permettent d’observer ; il ne garantit ni ventes ni résultats.';

  static const terms = [
    ('N/D (non disponible)', 'La donnée manque. Le critère n’est jamais compté comme 0 ; il réduit la couverture.'),
    ('N/A (non applicable)', 'Le critère ne concerne pas cet audit ou ce réseau ; il est retiré du calcul.'),
    (
      'Couverture',
      'Part des critères applicables qui ont pu être évalués. Sous 40 %, le score n’est pas publié ; sous 80 %, il est '
          'signalé comme partiel.',
    ),
    ('Niveaux', '90 et plus : excellent ; 80 : très bon ; 65 : bon ; 50 : à améliorer ; en dessous : insuffisant.'),
    (
      'Fiabilité',
      'Indication de la solidité des sources (un export pèse plus qu’une saisie). C’est une convention, pas une '
          'probabilité.',
    ),
  ];

  static const comparison =
      'Deux audits ne se comparent que sur le même réseau, la même méthode et des périodes de durée comparable ; la '
      'comparaison porte sur les critères évalués dans les deux.';

  static const advice = [
    'Chaque conseil part d’un constat tiré de vos données et précise l’action, l’effort, un coût indicatif et '
        'l’indicateur à suivre. Sa priorité combine l’impact, l’urgence, la facilité et le coût. L’écran Conseils réunit '
        'ceux du dernier audit de chaque espace.',
    'Depuis le résultat d’un audit, retenez les conseils à suivre : ils deviennent un plan d’action sur 30 jours, avec '
        'des tâches datées dont vous suivez l’avancement. Le rapport PDF reprend le score, ses limites, les conseils et '
        'le plan.',
  ];

  static const offline =
      'Les données déjà consultées restent lisibles sur l’appareil. Un audit, un plan d’action ou l’état d’une tâche '
      'enregistrés sans réseau sont gardés sur l’appareil et envoyés au retour de la connexion, sans doublon. Les autres '
      'modifications demandent une connexion.';

  static const data =
      'Chaque espace est isolé : seules les personnes qui y ont accès voient ses audits. Depuis votre profil, vous pouvez '
      'exporter vos données ou supprimer votre compte ; un espace se supprime depuis sa fiche. Les règles complètes sont '
      'dans la page Confidentialité.';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget section(String title, List<Widget> children) => Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(StSpace.cardPadding),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: [
              Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
              ...children,
            ],
          ),
        ),
      ),
    );
    Widget link(String label, VoidCallback onPressed) => Align(
      alignment: Alignment.centerLeft,
      child: TextButton(onPressed: onPressed, child: Text(label)),
    );
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Row(
          children: [
            const StIconTile(icon: LucideIcons.lifeBuoy, tone: StHue.blue, size: StTileSize.lg),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(header: true, child: Text('Aide', style: theme.textTheme.headlineLarge)),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'Comment Stratéo analyse vos réseaux sociaux, et ce que veulent dire ses résultats.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        section('Réaliser un audit', [for (final p in audit) Text(p)]),
        section('Le Stratéo Score', [
          const Text(score),
          for (final (term, definition) in terms)
            MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(term, style: theme.textTheme.titleSmall),
                  Text(definition, style: theme.textTheme.bodyMedium),
                ],
              ),
            ),
          const Text(comparison),
        ]),
        section('Conseils et plan d’action', [
          for (final p in advice) Text(p),
          link('Ouvrir les conseils', () => context.go('/conseils')),
        ]),
        section('Sans connexion', [const Text(offline)]),
        section('Vos données', [
          const Text(data),
          link('Règles de confidentialité', () => context.push('/confidentialite')),
        ]),
      ],
    );
  }
}
