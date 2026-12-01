import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../tokens.g.dart';

/// Étapes réelles du pipeline (miroir de audit-progress.tsx).
const List<(String, String)> auditStages = [
  ('validating', 'Vérification des données'),
  ('preprocessing', 'Préparation'),
  ('analyzing', 'Analyse'),
  ('scoring', 'Calcul du score'),
  ('generating', 'Génération du rapport'),
];

enum AuditStepState { done, current, pending, failed }

List<AuditStepState> stageStates(String status, {String? failedStage}) {
  final index = auditStages.indexWhere((s) => s.$1 == status);
  return [
    for (var i = 0; i < auditStages.length; i++)
      if (status == 'completed' || status == 'partial')
        AuditStepState.done
      else if (status == 'failed')
        _failedState(i, auditStages.indexWhere((s) => s.$1 == failedStage))
      else if (index < 0)
        AuditStepState.pending
      else
        i < index
            ? AuditStepState.done
            : i == index
            ? AuditStepState.current
            : AuditStepState.pending,
  ];
}

AuditStepState _failedState(int i, int failedIndex) {
  if (failedIndex < 0) return AuditStepState.pending;
  if (i < failedIndex) return AuditStepState.done;
  return i == failedIndex ? AuditStepState.failed : AuditStepState.pending;
}

const Map<String, String> _statusText = {
  'draft': 'Audit en préparation : ajoutez vos données puis lancez l’analyse.',
  'queued': 'Audit en file d’attente.',
  'completed': 'Audit terminé.',
  'partial': 'Audit terminé avec des données partielles.',
  'failed': 'L’audit s’est interrompu. Vos données sont conservées : vous pouvez le relancer.',
  'cancelled': 'Audit annulé.',
};

/// Progression réelle uniquement : aucun pourcentage simulé.
class StAuditProgress extends StatelessWidget {
  const StAuditProgress({super.key, required this.status, this.failedStage});

  final String status;
  final String? failedStage;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final states = stageStates(status, failedStage: failedStage);
    final muted = theme.colorScheme.onSurfaceVariant;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var i = 0; i < auditStages.length; i++)
          Semantics(
            label:
                '${auditStages[i].$2}, ${switch (states[i]) {
                  AuditStepState.done => 'terminé',
                  AuditStepState.current => 'en cours',
                  AuditStepState.failed => 'échec',
                  AuditStepState.pending => 'à venir',
                }}',
            excludeSemantics: true,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Icon(
                    switch (states[i]) {
                      AuditStepState.done => LucideIcons.check,
                      AuditStepState.current => LucideIcons.loaderCircle,
                      AuditStepState.failed => LucideIcons.circleX,
                      AuditStepState.pending => LucideIcons.circle,
                    },
                    size: 20,
                    color: switch (states[i]) {
                      AuditStepState.done => dark ? StDark.successText : StLight.successText,
                      AuditStepState.current => dark ? StDark.primaryText : StLight.primaryText,
                      AuditStepState.failed => dark ? StDark.errorText : StLight.errorText,
                      AuditStepState.pending => muted,
                    },
                  ),
                  const SizedBox(width: 12),
                  Text(
                    auditStages[i].$2,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: states[i] == AuditStepState.pending ? muted : theme.colorScheme.onSurface,
                      fontWeight: states[i] == AuditStepState.current ? FontWeight.w600 : null,
                      fontVariations: states[i] == AuditStepState.current ? const [FontVariation.weight(600)] : null,
                    ),
                  ),
                ],
              ),
            ),
          ),
        if (_statusText[status] != null) ...[
          const SizedBox(height: 8),
          Semantics(liveRegion: true, child: Text(_statusText[status]!, style: theme.textTheme.bodyMedium)),
        ],
      ],
    );
  }
}
