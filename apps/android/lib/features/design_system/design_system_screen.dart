import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart';

import '../../design/components.dart';
import '../../design/tokens.g.dart';

/// Galerie du Design System (phase 7). Valeurs d'exemple uniquement, aucune donnée réelle.
class DesignSystemScreen extends StatelessWidget {
  const DesignSystemScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Design System')),
      body: const SingleChildScrollView(padding: EdgeInsets.all(StSpace.screenMargin), child: DesignSystemGallery()),
    );
  }
}

class DesignSystemGallery extends StatelessWidget {
  const DesignSystemGallery({super.key});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget section(String title, Widget child) => Padding(
      padding: const EdgeInsets.only(bottom: 32),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Semantics(header: true, child: Text(title, style: t.headlineMedium)),
          const SizedBox(height: 12),
          child,
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'Composants de référence. Les valeurs affichées sont des exemples de mise au point de l’interface, '
          'pas des données.',
          style: t.bodyMedium,
        ),
        const SizedBox(height: 24),
        section(
          'Boutons',
          Wrap(
            spacing: 12,
            runSpacing: 12,
            children: [
              StButton(label: 'Nouvel audit', icon: LucideIcons.plus, onPressed: () {}),
              StButton(label: 'Importer', variant: StButtonVariant.secondary, onPressed: () {}),
              StButton(label: 'Annuler', variant: StButtonVariant.ghost, onPressed: () {}),
              StButton(label: 'Supprimer', variant: StButtonVariant.danger, onPressed: () {}),
              const StButton(label: 'Analyse en cours', loading: true, onPressed: null),
              StIconButton(icon: LucideIcons.search, label: 'Rechercher', onPressed: () {}),
            ],
          ),
        ),
        section(
          'Champs',
          const Column(
            children: [
              StTextField(label: 'Nom de l’entreprise', required: true, help: 'Tel qu’il apparaît sur vos pages.'),
              SizedBox(height: 16),
              StTextField(label: 'Lien du profil', error: 'Saisissez une adresse complète commençant par https://'),
            ],
          ),
        ),
        section(
          'Badges',
          const Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              StBadge(label: 'Brouillon'),
              StBadge(label: 'Client', tone: StTone.primary),
              StBadge(label: 'Prospect', tone: StTone.info),
              StBadge(label: 'Terminé', tone: StTone.success),
              StBadge(label: 'Score partiel', tone: StTone.warning),
              StBadge(label: 'Échec', tone: StTone.danger),
            ],
          ),
        ),
        section(
          'Messages',
          const Column(
            children: [
              StAlert(title: 'Données importées vérifiées', message: 'Les valeurs extraites ont été validées.'),
              SizedBox(height: 12),
              StAlert(title: 'Fichier refusé', message: 'Ce fichier dépasse 10 Mo.', tone: StTone.danger),
              SizedBox(height: 12),
              StOfflineBanner(),
            ],
          ),
        ),
        section(
          'Stratéo Score',
          const Column(
            children: [
              StCard(
                child: Center(
                  child: StScoreGauge(score: 79.6, coverage: 95, status: ScoreStatus.published, reliability: 0.83),
                ),
              ),
              SizedBox(height: 12),
              StCard(
                child: Center(
                  child: StScoreGauge(score: 57.5, coverage: 62, status: ScoreStatus.partial, reliability: 0.71),
                ),
              ),
              SizedBox(height: 12),
              StCard(
                child: Center(child: StScoreGauge(score: null, coverage: 39, status: ScoreStatus.insufficientCoverage)),
              ),
            ],
          ),
        ),
        section(
          'Progression d’un audit',
          const StCard(
            child: StAuditProgress(status: 'failed', failedStage: 'scoring'),
          ),
        ),
        section(
          'États',
          Column(
            children: [
              StCard(
                child: StEmptyState(
                  icon: LucideIcons.fileText,
                  title: 'Aucun audit pour ce client',
                  message: 'Importez une capture ou un export de statistiques pour lancer le premier audit.',
                  action: StButton(label: 'Nouvel audit', icon: LucideIcons.plus, onPressed: () {}),
                ),
              ),
              const SizedBox(height: 12),
              StCard(child: StErrorState(onRetry: () {})),
              const SizedBox(height: 12),
              const StCard(child: StLoadingState(label: 'Chargement des audits…')),
            ],
          ),
        ),
      ],
    );
  }
}
