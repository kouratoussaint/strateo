import 'package:material_ui/material_ui.dart';

import '../../audit/readable.dart';
import '../../data/audits.dart';
import '../../design/components.dart';
import '../audits/audit_labels.dart';

/// Une recommandation : priorité, état, constat, action, effort, coût, indicateur, base et critère (parité Web :
/// résultats d'un audit et écran Conseils).
class RecommendationTile extends StatelessWidget {
  const RecommendationTile({super.key, required this.r, required this.criterionLabel, this.footer, this.dimension});

  final StoredRecommendation r;

  /// Dimension du critère (icône de la tuile, ADR-0055) ; icône générique si inconnue.
  final String? dimension;
  final String Function(String id) criterionLabel;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (icon, hue) = dimensionVisual(dimension);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: theme.scaffoldBackgroundColor.withValues(alpha: 0.4),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: theme.colorScheme.outlineVariant),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          StIconTile(icon: icon, tone: hue),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(r.observation, style: theme.textTheme.bodyLarge?.copyWith(fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    if (r.priorityLevel != null)
                      StBadge(
                        label: priorityLabels[r.priorityLevel] ?? r.priorityLevel!,
                        tone: priorityTones[r.priorityLevel] ?? StTone.neutral,
                      ),
                    if (recommendationStatusLabels[r.status] != null)
                      StBadge(label: recommendationStatusLabels[r.status]!, tone: StTone.success),
                  ],
                ),
                const SizedBox(height: 6),
                Text(r.action),
                Text(
                  [
                    if (r.effort != null) effortLabels[r.effort] ?? r.effort!,
                    formatFcfa(r.costFcfa),
                    if (r.kpi != null) 'Indicateur de suivi : ${readableKpi(r.kpi, criterionLabel)}',
                    if (r.basis != null) 'Fondé sur : ${basisLabels[r.basis] ?? r.basis}',
                    if (r.criterionId != null) 'Critère : ${criterionLabel(r.criterionId!)}',
                  ].join(' · '),
                  style: theme.textTheme.bodyMedium,
                ),
                if (footer != null) ...[const SizedBox(height: 4), footer!],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
