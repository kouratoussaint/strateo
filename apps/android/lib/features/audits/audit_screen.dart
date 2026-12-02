import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../../app/auth_controller.dart';
import '../../audit/draft.dart';
import '../../audit/framework.dart';
import '../../data/audits.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../history/comparison_section.dart';
import '../history/delete_audit.dart';
import '../plan/plan_section.dart';
import '../report/report_button.dart';
import 'audit_labels.dart';

/// Résultat d'un audit enregistré (parité avec le Web) : score, dimensions, recommandations, critères, sources.
class AuditScreen extends ConsumerWidget {
  const AuditScreen({super.key, required this.auditId});

  final String auditId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final audit = ref.watch(auditProvider(auditId));
    final framework = ref.watch(frameworkProvider).value;
    return switch (audit) {
      AsyncValue(:final value?) => _Body(
        a: value,
        framework: framework,
        editable: ref.watch(workspaceDetailProvider(value.summary.workspaceId)).value?.canWrite ?? false,
      ),
      AsyncValue(hasError: true) => StErrorState(
        title: 'Audit indisponible',
        message: dataErrorMessage(audit.error),
        onRetry: () => ref.invalidate(auditProvider(auditId)),
      ),
      _ => const StLoadingState(label: 'Chargement de l’audit…'),
    };
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.a, required this.framework, required this.editable});

  final AuditDetail a;
  final sc.Framework? framework;
  final bool editable;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = a.summary;
    String label(String id) => framework == null ? id : criterionLabel(framework!, id);
    Widget card(String title, List<Widget> children) => Card(
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(header: true, child: Text(title, style: theme.textTheme.titleLarge)),
            const SizedBox(height: 12),
            ...children,
          ],
        ),
      ),
    );
    final inScope = a.criteria.where((c) => c.status != 'not_applicable').toList();
    final byDimension = <String, List<StoredCriterion>>{};
    for (final c in inScope) {
      final d = framework == null ? 'autre' : (criterionDimension(framework!, c.criterionId) ?? 'autre');
      byDimension.putIfAbsent(d, () => []).add(c);
    }
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Semantics(header: true, child: Text(auditTypeLabels[s.type] ?? s.type, style: theme.textTheme.headlineLarge)),
        const SizedBox(height: 4),
        Text(
          '${s.platform ?? 'Réseau non précisé'} · du ${formatIsoDate(s.periodStart)} au ${formatIsoDate(s.periodEnd)}'
          '${s.completedAt != null ? ' · réalisé le ${formatIsoDate(s.completedAt!)}' : ''}',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 12),
        ReportButton(audit: a),
        const SizedBox(height: 16),
        card('Stratéo Score', [
          StScoreGauge(
            score: s.globalScore,
            coverage: s.coverage,
            status: sc.ScoreStatus.values.firstWhere(
              (v) => v.wire == s.scoreStatus,
              orElse: () => sc.ScoreStatus.unavailable,
            ),
            reliability: a.reliability,
          ),
          const SizedBox(height: 12),
          for (final d in a.dimensions.where((d) => !d.excluded))
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Expanded(child: Text(dimensionLabels[d.dimensionId] ?? d.dimensionId)),
                  Text(formatScore(d.score)),
                ],
              ),
            ),
        ]),
        const SizedBox(height: 16),
        card('Recommandations (${a.recommendations.length})', [
          if (a.recommendations.isEmpty)
            const Text('Aucune recommandation ne peut être justifiée par les données de cet audit.'),
          for (final r in a.recommendations)
            Padding(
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
                      if (r.kpi != null) 'Indicateur de suivi : ${r.kpi}',
                      if (r.basis != null) 'Base : ${basisLabels[r.basis] ?? r.basis}',
                      if (r.criterionId != null) 'Critère : ${label(r.criterionId!)}',
                    ].join(' · '),
                    style: theme.textTheme.bodyMedium,
                  ),
                ],
              ),
            ),
        ]),
        const SizedBox(height: 16),
        card('Plan d’action', [PlanSection(audit: a, editable: editable)]),
        const SizedBox(height: 16),
        card('Évolution', [ComparisonSection(audit: a)]),
        const SizedBox(height: 16),
        card('Critères analysés', [
          Text(
            'N/D : donnée non disponible (jamais comptée comme 0). Les critères hors du périmètre de cet audit ne sont pas affichés.',
            style: theme.textTheme.bodyMedium,
          ),
          for (final entry in byDimension.entries) ...[
            const SizedBox(height: 12),
            Semantics(
              header: true,
              child: Text(dimensionLabels[entry.key] ?? entry.key, style: theme.textTheme.bodyLarge),
            ),
            for (final c in entry.value)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(child: Text(label(c.criterionId))),
                        if (c.status == 'evaluated') Text(formatScore(c.score)) else const StBadge(label: 'N/D'),
                      ],
                    ),
                    if (c.justification != null) Text(c.justification!, style: theme.textTheme.bodyMedium),
                  ],
                ),
              ),
          ],
        ]),
        const SizedBox(height: 16),
        card('Sources et limites', [
          for (final e in a.evidence)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text('${e.provenance} (${evidenceSourceLabels[e.source] ?? e.source})'),
            ),
          const SizedBox(height: 8),
          StAlert(
            title: 'Méthode',
            message:
                'Analyse déterministe Stratéo Core (référentiel ${a.frameworkVersion}, moteur ${a.engineVersion ?? 'non précisé'}), '
                'sans intelligence artificielle. Le score ne mesure que les critères observables avec les données fournies ; '
                'il ne garantit ni ventes ni résultats.',
          ),
        ]),
        if (editable) ...[
          const SizedBox(height: 16),
          DeleteAudit(auditId: a.summary.id, workspaceId: a.summary.workspaceId),
        ],
      ],
    );
  }
}
