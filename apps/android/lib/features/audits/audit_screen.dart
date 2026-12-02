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
import '../advice/recommendation_tile.dart';
import '../history/comparison_section.dart';
import '../history/delete_audit.dart';
import '../plan/plan_section.dart';
import '../report/report_button.dart';
import 'audit_labels.dart';

/// Nombre de recommandations affichées d'emblée ; les suivantes sont repliées (ADR-0054, parité Web).
const topRecommendations = 5;

/// Résultat d'un audit enregistré (parité Web, ADR-0054) : score, priorités, critères, plan, évolution, sources.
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
    String dimensionOf(String id) => framework == null ? 'autre' : (criterionDimension(framework!, id) ?? 'autre');
    final evaluated = a.criteria.where((c) => c.status == 'evaluated').toList();
    final unavailable = a.criteria.where((c) => c.status == 'unavailable').toList();
    final byDimension = <String, List<StoredCriterion>>{};
    for (final c in evaluated) {
      byDimension.putIfAbsent(dimensionOf(c.criterionId), () => []).add(c);
    }
    final dims = a.dimensions.where((d) => !d.excluded).toList();
    final withoutData = [
      for (final d in dims)
        if (d.score == null) dimensionLabels[d.dimensionId] ?? d.dimensionId,
    ];
    final recs = a.recommendations;
    final top = recs.take(topRecommendations).toList();
    final rest = recs.skip(topRecommendations).toList();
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
          if (s.globalScore == null) ...[
            const SizedBox(height: 12),
            StAlert(
              title: 'Score global non calculé',
              message:
                  'Les données fournies ne couvrent pas assez de critères pour un score fiable'
                  '${withoutData.isEmpty ? '' : ' ; ajoutez des données pour : ${withoutData.join(', ')}'}. '
                  'Les scores par dimension et les priorités ci-dessous restent valables.',
            ),
          ],
          const SizedBox(height: 12),
          for (final d in dims)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(
                children: [
                  Expanded(child: Text(dimensionLabels[d.dimensionId] ?? d.dimensionId)),
                  Text(
                    formatScore(d.score),
                    style: d.score == null
                        ? theme.textTheme.bodyMedium
                        : theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
                  ),
                ],
              ),
            ),
        ]),
        const SizedBox(height: 16),
        card('Priorités (${recs.length})', [
          if (recs.isEmpty) const Text('Aucune recommandation ne peut être justifiée par les données de cet audit.'),
          for (final r in top) RecommendationTile(r: r, criterionLabel: label),
          if (rest.isNotEmpty)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              title: Text(
                rest.length == 1 ? 'Voir l’autre recommandation' : 'Voir les ${rest.length} autres recommandations',
              ),
              children: [for (final r in rest) RecommendationTile(r: r, criterionLabel: label)],
            ),
        ]),
        const SizedBox(height: 16),
        card('Critères analysés', [
          Text(
            'Chaque note indique ce qui a été observé. Les critères hors du périmètre de cet audit ne sont pas affichés.',
            style: theme.textTheme.bodyMedium,
          ),
          if (evaluated.isEmpty) const Text('Aucun critère n’a pu être noté avec les données fournies.'),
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
          if (unavailable.isNotEmpty)
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              title: Text('Non évalué faute de données (${unavailable.length})'),
              children: [
                Text(
                  'N/D : donnée non disponible, jamais comptée comme 0. Fournissez ces éléments au prochain audit pour '
                  'que ces critères soient notés.',
                  style: theme.textTheme.bodyMedium,
                ),
                for (final c in unavailable)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                '${label(c.criterionId)} · ${dimensionLabels[dimensionOf(c.criterionId)] ?? ''}',
                              ),
                            ),
                            const StBadge(label: 'N/D'),
                          ],
                        ),
                        Text(
                          c.justification ?? 'Donnée non fournie dans cet audit.',
                          style: theme.textTheme.bodyMedium,
                        ),
                      ],
                    ),
                  ),
              ],
            ),
        ]),
        const SizedBox(height: 16),
        card('Plan d’action', [PlanSection(audit: a, editable: editable)]),
        const SizedBox(height: 16),
        card('Évolution', [ComparisonSection(audit: a)]),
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
