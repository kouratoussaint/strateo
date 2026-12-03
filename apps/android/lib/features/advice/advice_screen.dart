import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../audit/draft.dart';
import '../../audit/framework.dart';
import '../../data/audit_lists.dart';
import '../../data/audits.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../audits/audit_labels.dart';
import '../audits/audits_screen.dart' show filterDropdown;
import 'recommendation_tile.dart';

List<FilterOption> _options(String all, Map<String, String> labels) => [
  (value: '', label: all),
  for (final e in labels.entries) (value: e.key, label: e.value),
];

final _priorityOptions = _options('Toutes les priorités', priorityLabels);
final _effortOptions = _options('Tous les efforts', effortLabels);
final _statusOptions = _options('Tous les états', recommendationStatusFilterLabels);

/// Conseils du dernier audit terminé de chaque espace actif, du plus prioritaire au moins prioritaire, filtrables ;
/// chacun renvoie à l'audit qui le justifie (parité Web, ADR-0041).
class AdviceScreen extends ConsumerStatefulWidget {
  const AdviceScreen({super.key});

  @override
  ConsumerState<AdviceScreen> createState() => _AdviceScreenState();
}

class _AdviceScreenState extends ConsumerState<AdviceScreen> {
  AdviceFilters _filters = const AdviceFilters();
  int _reset = 0;

  void _retry() => ref
    ..invalidate(allAuditsProvider)
    ..invalidate(adviceProvider);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final advice = ref.watch(adviceProvider);
    final framework = ref.watch(frameworkProvider).value;
    String label(String id) => framework == null ? id : criterionLabel(framework, id);
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Row(
          children: [
            const StIconTile(icon: LucideIcons.lightbulb, tone: StHue.yellow, size: StTileSize.lg),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(header: true, child: Text('Conseils', style: theme.textTheme.headlineLarge)),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'Les recommandations du dernier audit de chaque espace, de la plus prioritaire à la moins prioritaire. Chacune '
          'est justifiée par les données de son audit ; aucune ne garantit de résultat.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        ...switch (advice) {
          AsyncValue(:final value?) => _content(context, value, label),
          AsyncValue(hasError: true) => [
            StErrorState(title: 'Conseils indisponibles', message: dataErrorMessage(advice.error), onRetry: _retry),
          ],
          _ => [const StLoadingState(label: 'Chargement des conseils…')],
        },
      ],
    );
  }

  List<Widget> _content(BuildContext context, Advice value, String Function(String) label) {
    final theme = Theme.of(context);
    final framework = ref.watch(frameworkProvider).value;
    if (value.audits.isEmpty) {
      return [
        StEmptyState(
          icon: LucideIcons.lightbulb,
          title: 'Aucun conseil pour l’instant',
          message: 'Les conseils apparaissent après un premier audit terminé. Ils sont tirés de vos données, jamais génériques.',
          action: StButton(label: 'Lancer un audit', onPressed: () => context.go('/audits')),
        ),
      ];
    }
    if (value.items.isEmpty) {
      return [
        Text(
          'Les derniers audits n’ont produit aucune recommandation justifiable par leurs données.',
          style: theme.textTheme.bodyMedium,
        ),
      ];
    }
    final byAudit = {for (final a in value.audits) a.summary.id: a};
    final shown = filterAdvice(value.items, _filters);
    final workspaceOptions = workspaceFilterOptions(value.audits);
    void set(AdviceFilters f) => setState(() => _filters = f);
    return [
      if (workspaceOptions.length > 2)
        filterDropdown(
          label: 'Espace',
          value: _filters.workspaceId,
          options: workspaceOptions,
          resetKey: _reset,
          onChanged: (v) => set(_filters.copyWith(workspaceId: v)),
        ),
      filterDropdown(
        label: 'Priorité',
        value: _filters.priority,
        options: _priorityOptions,
        resetKey: _reset,
        onChanged: (v) => set(_filters.copyWith(priority: v)),
      ),
      filterDropdown(
        label: 'Effort',
        value: _filters.effort,
        options: _effortOptions,
        resetKey: _reset,
        onChanged: (v) => set(_filters.copyWith(effort: v)),
      ),
      filterDropdown(
        label: 'État',
        value: _filters.status,
        options: _statusOptions,
        resetKey: _reset,
        onChanged: (v) => set(_filters.copyWith(status: v)),
      ),
      Semantics(
        liveRegion: true,
        child: Text(
          shown.isEmpty
              ? 'Aucun conseil ne correspond à ces filtres.'
              : '${shown.length} conseil${shown.length > 1 ? 's' : ''}${_filters.active ? ' correspondant aux filtres' : ''}',
          style: theme.textTheme.bodyMedium,
        ),
      ),
      if (shown.isEmpty)
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Effacer les filtres',
            variant: StButtonVariant.secondary,
            onPressed: () => setState(() {
              _filters = const AdviceFilters();
              _reset++;
            }),
          ),
        ),
      const SizedBox(height: 12),
      for (final item in shown)
        RecommendationTile(
          r: item.recommendation,
          criterionLabel: label,
          dimension: framework == null || item.recommendation.criterionId == null
              ? null
              : criterionDimension(framework, item.recommendation.criterionId!),
          footer: switch (byAudit[item.auditId]) {
            final AuditListItem a => _AuditLink(a: a),
            null => null,
          },
        ),
      Text(
        'Pour transformer des conseils en tâches datées, ouvrez leur audit et créez son plan d’action.',
        style: theme.textTheme.bodyMedium,
      ),
    ];
  }
}

/// Renvoi vers l'audit qui justifie un conseil.
class _AuditLink extends StatelessWidget {
  const _AuditLink({required this.a});

  final AuditListItem a;

  @override
  Widget build(BuildContext context) {
    final s = a.summary;
    final text =
        '${a.workspaceName} · ${auditTypeLabels[s.type] ?? s.type} du ${formatIsoDate(s.completedAt ?? s.periodEnd)}';
    return Semantics(
      link: true,
      child: InkWell(
        onTap: () => context.push('/audits/${s.id}'),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Text(
              text,
              style: TextStyle(
                color: Theme.of(context).brightness == Brightness.dark ? StDark.primaryText : StLight.primaryText,
                decoration: TextDecoration.underline,
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
