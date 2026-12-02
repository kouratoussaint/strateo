import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../../app/auth_controller.dart';
import '../../audit/compare.dart';
import '../../audit/describe.dart';
import '../../audit/draft.dart';
import '../../audit/framework.dart';
import '../../data/audits.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../audits/audit_labels.dart';

String auditOptionLabel(AuditSummary s) =>
    '${auditTypeLabels[s.type] ?? s.type} · ${s.platform ?? 'réseau non précisé'} · '
    '${formatIsoDate(s.periodStart)} – ${formatIsoDate(s.periodEnd)}';

String _score(double? v) => v == null ? 'N/D' : '${sc.formatScoreFr(v)} / 100';

/// Écart en points avec signe explicite (« +10 points », « -2,5 points », « inchangé »), parité Web.
String formatChange(double v) {
  if (v == 0) return 'inchangé';
  final sign = v > 0 ? '+' : '-';
  return '$sign${formatDecimal(v.abs())} point${v.abs() >= 2 ? 's' : ''}';
}

/// Historique : évolution par rapport à un audit antérieur de l'espace, seulement si les deux sont comparables.
class ComparisonSection extends ConsumerStatefulWidget {
  const ComparisonSection({super.key, required this.audit});

  final AuditDetail audit;

  @override
  ConsumerState<ComparisonSection> createState() => _ComparisonSectionState();
}

class _ComparisonSectionState extends ConsumerState<ComparisonSection> {
  String? _chosen;

  @override
  Widget build(BuildContext context) {
    final a = widget.audit;
    final list = ref.watch(workspaceAuditsProvider(a.summary.workspaceId));
    return switch (list) {
      AsyncValue(hasError: true) => StAlert(
        title: 'Historique indisponible',
        message: dataErrorMessage(list.error),
        tone: StTone.danger,
      ),
      AsyncValue(:final value?) => _body(earlierAudits(value, a.summary)),
      _ => const StLoadingState(label: 'Chargement de l’historique…'),
    };
  }

  Widget _body(List<AuditSummary> candidates) {
    if (candidates.isEmpty) {
      return const Text(
        'Aucun audit antérieur dans cet espace. Réalisez un nouvel audit sur une période de même durée pour mesurer l’évolution.',
      );
    }
    final selected = candidates.any((c) => c.id == _chosen) ? _chosen! : candidates.first.id;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<String>(
          initialValue: selected,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Audit comparé'),
          items: [
            for (final c in candidates)
              DropdownMenuItem(
                value: c.id,
                child: Text(auditOptionLabel(c), overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (v) => setState(() => _chosen = v),
        ),
        const SizedBox(height: 12),
        _Reference(key: ValueKey(selected), id: selected, current: widget.audit),
      ],
    );
  }
}

class _Reference extends ConsumerWidget {
  const _Reference({super.key, required this.id, required this.current});

  final String id;
  final AuditDetail current;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reference = ref.watch(auditProvider(id));
    final framework = ref.watch(frameworkProvider);
    if (reference.hasError) {
      return StAlert(
        title: 'Audit comparé indisponible',
        message: dataErrorMessage(reference.error),
        tone: StTone.danger,
      );
    }
    final r = reference.value;
    final f = framework.value;
    if (r == null || f == null) return const StLoadingState(label: 'Chargement de l’audit comparé…');
    final comparison = compare(f, r, current);
    if (comparison == null) {
      return const StAlert(
        title: 'Comparaison impossible',
        message: 'Les données enregistrées d’un des deux audits sont incomplètes.',
        tone: StTone.warning,
      );
    }
    final result = comparison.result;
    if (!result.comparable) {
      return StAlert(
        title: 'Ces audits ne sont pas comparables',
        message: [for (final i in result.issues) '• ${issueLabels[i]}'].join('\n'),
        tone: StTone.warning,
      );
    }
    final theme = Theme.of(context);
    final n = result.commonCriteria.length;
    Widget row(String label, String value, {bool strong = false}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: theme.textTheme.bodyMedium)),
          Flexible(
            child: Text(value, textAlign: TextAlign.end, style: strong ? theme.textTheme.titleMedium : null),
          ),
        ],
      ),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Comparaison sur $n critère${n > 1 ? 's' : ''} évalué${n > 1 ? 's' : ''} dans les deux audits.'),
        if (result.recomputedOnIntersection) ...[
          const SizedBox(height: 8),
          const StAlert(
            title: 'Scores recalculés sur les critères communs',
            message: 'Ils peuvent différer des scores affichés pour chaque audit : seuls les critères évalués dans les deux audits sont comparés.',
          ),
        ],
        const SizedBox(height: 8),
        row('Audit comparé', _score(result.previous?.globalScore)),
        row('Cet audit', _score(result.current?.globalScore)),
        row(
          'Évolution',
          result.delta == null
              ? 'N/D : au moins un des deux scores n’est pas publiable sur les critères communs.'
              : formatChange(result.delta!),
          strong: true,
        ),
        const SizedBox(height: 8),
        for (final c in comparison.changes)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(criterionLabel(f, c.criterionId), style: theme.textTheme.bodyLarge),
                Text(
                  '${_score(c.before)} → ${_score(c.after)} · ${formatChange(c.change)}',
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ),
          ),
      ],
    );
  }
}
