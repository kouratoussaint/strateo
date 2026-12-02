import 'package:material_ui/material_ui.dart';

import '../../audit/readable.dart';
import '../../data/audits.dart';
import '../../design/components.dart';
import '../audits/audit_labels.dart';

/// Une recommandation : priorité, état, constat, action, effort, coût, indicateur, base et critère (parité Web :
/// résultats d'un audit et écran Conseils).
class RecommendationTile extends StatelessWidget {
  const RecommendationTile({super.key, required this.r, required this.criterionLabel, this.footer});

  final StoredRecommendation r;
  final String Function(String id) criterionLabel;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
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
          const SizedBox(height: 4),
          Text(r.observation, style: theme.textTheme.bodyLarge),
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
    );
  }
}
