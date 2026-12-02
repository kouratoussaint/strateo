import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../audit/draft.dart';
import '../../data/audit_lists.dart';
import '../../data/audits.dart';
import '../../data/geo.dart';
import '../../data/plans.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../audits/audit_labels.dart';

/// Tâches et conseils montrés à l'accueil ; la suite est dans les plans d'action et l'écran Conseils (ADR-0042).
const homeTasks = 5;
const homeAdvice = 3;

/// Dernier audit terminé d'un espace : score seulement s'il est publié (jamais 0), type et date (parité Web).
String latestAuditLine(AuditListItem a) {
  final s = a.summary;
  final score = s.globalScore == null
      ? 'score non publié'
      : '${formatScore(s.globalScore)}${s.scoreStatus == 'partial' ? ' (partiel)' : ''}';
  return 'Dernier audit : $score · ${auditTypeLabels[s.type] ?? s.type} du ${formatIsoDate(s.completedAt ?? s.periodEnd)}';
}

/// Accueil connecté : tâches à échéance, conseils prioritaires et espaces avec leur dernier audit (ADR-0042). Seules
/// de vraies données sont montrées ; sans audit ni plan, l'accueil reste celui d'un compte qui démarre.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final profile = ref.watch(profileProvider);
    final workspaces = ref.watch(workspacesProvider);
    final sectors = ref.watch(sectorsProvider).value ?? const <Sector>[];
    final name = profile.value?.displayName;
    final mode = profile.value?.accountMode;
    final clients = mode == AccountMode.smm || mode == AccountMode.agency;
    final audits = ref.watch(allAuditsProvider).value;
    final latest = audits == null ? null : {for (final a in latestAuditPerWorkspace(audits)) a.summary.workspaceId: a};
    final tasks = ref.watch(openTasksProvider);
    final advice = ref.watch(adviceProvider).value;
    // Conseils à traiter (pas encore dans un plan) de priorité haute ou très haute.
    final priorities = [
      for (final r in advice?.items ?? const <AdviceItem>[])
        if (r.recommendation.status == 'open' &&
            (r.recommendation.priorityLevel == 'very_high' || r.recommendation.priorityLevel == 'high'))
          r,
    ].take(homeAdvice).toList();
    final names = {for (final a in advice?.audits ?? const <AuditListItem>[]) a.summary.id: a.workspaceName};
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        if (profile.isLoading)
          const Align(alignment: Alignment.centerLeft, child: StSkeleton(width: 220, height: 36))
        else
          Semantics(
            header: true,
            child: Text(
              name == null || name.isEmpty ? 'Bonjour' : 'Bonjour $name',
              style: theme.textTheme.headlineLarge,
            ),
          ),
        const SizedBox(height: 4),
        Text('Votre stratégie digitale, intelligemment.', style: theme.textTheme.bodyMedium),
        const SizedBox(height: 24),
        if (profile.hasError) ...[
          StErrorState(
            title: 'Profil indisponible',
            message: dataErrorMessage(profile.error),
            onRetry: () => ref.invalidate(profileProvider),
          ),
          const SizedBox(height: 16),
        ],
        if (tasks.value case final list? when list.isNotEmpty) ...[_Tasks(tasks: list), const SizedBox(height: 24)],
        if (tasks.hasError && tasks.value == null) ...[
          StAlert(
            tone: StTone.danger,
            title: 'Tâches indisponibles',
            message: dataErrorMessage(tasks.error),
            action: StButton(
              label: 'Réessayer',
              variant: StButtonVariant.secondary,
              icon: LucideIcons.refreshCw,
              onPressed: () => ref.invalidate(openTasksProvider),
            ),
          ),
          const SizedBox(height: 24),
        ],
        if (priorities.isNotEmpty) ...[_Priorities(items: priorities, names: names), const SizedBox(height: 24)],
        Semantics(
          header: true,
          child: Text(clients ? 'Mes clients' : 'Mon espace', style: theme.textTheme.headlineMedium),
        ),
        const SizedBox(height: 12),
        if (workspaces.isLoading) const StSkeleton(height: 96),
        if (workspaces.hasError)
          StErrorState(
            title: 'Espaces indisponibles',
            message: dataErrorMessage(workspaces.error),
            onRetry: () => ref.invalidate(workspacesProvider),
          ),
        for (final w in workspaces.value ?? const <WorkspaceSummary>[])
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: _WorkspaceCard(
              workspace: w,
              sectorLabel: sectors.where((s) => s.id == w.sectorId).firstOrNull?.label,
              showLatest: latest != null && !w.archived,
              latest: latest?[w.id],
            ),
          ),
        if (clients)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(onPressed: () => context.go('/clients'), child: const Text('Gérer mes clients')),
          ),
        if (clients) ...[
          const SizedBox(height: 16),
          Semantics(header: true, child: Text('Outils', style: theme.textTheme.titleLarge)),
          const SizedBox(height: 4),
          Text(
            'Analyser un texte, une image ou des couleurs, calculer un taux d’engagement.',
            style: theme.textTheme.bodyMedium,
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(onPressed: () => context.go('/outils'), child: const Text('Ouvrir les outils')),
          ),
        ],
      ],
    );
  }
}

class _WorkspaceCard extends StatelessWidget {
  const _WorkspaceCard({required this.workspace, required this.sectorLabel, this.showLatest = false, this.latest});

  final WorkspaceSummary workspace;
  final String? sectorLabel;

  /// Ligne « dernier audit » affichée : audits lus et espace actif.
  final bool showLatest;

  /// Dernier audit terminé de l'espace, ou null s'il n'y en a pas.
  final AuditListItem? latest;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final place = [
      workspace.city,
      countryByCode(workspace.country)?.label ?? workspace.country,
    ].whereType<String>().join(', ');
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push('/espaces/${workspace.id}'),
        child: Padding(
          padding: const EdgeInsets.all(StSpace.cardPadding),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(workspace.name, style: theme.textTheme.titleLarge),
                  StBadge(
                    label: workspaceTypeLabels[workspace.type]!,
                    tone: workspace.type == WorkspaceType.prospect ? StTone.warning : StTone.primary,
                  ),
                  if (workspace.archived) const StBadge(label: 'Archivé'),
                ],
              ),
              const SizedBox(height: 8),
              Text(sectorLabel ?? 'Secteur non renseigné', style: theme.textTheme.bodyMedium),
              if (place.isNotEmpty)
                Row(
                  children: [
                    Icon(LucideIcons.mapPin, size: 16, color: theme.colorScheme.onSurfaceVariant),
                    const SizedBox(width: 4),
                    Flexible(child: Text(place, style: theme.textTheme.bodyMedium)),
                  ],
                ),
              if (showLatest) ...[
                const SizedBox(height: 4),
                Text(
                  latest == null ? 'Aucun audit terminé' : latestAuditLine(latest!),
                  style: theme.textTheme.bodyMedium,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Tâches ouvertes les plus proches de leur échéance ; chacune ouvre l'audit de son plan.
class _Tasks extends StatelessWidget {
  const _Tasks({required this.tasks});

  final List<OpenTask> tasks;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = DateTime.now();
    final shown = tasks.take(homeTasks).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Text('À faire', style: theme.textTheme.headlineMedium)),
        const SizedBox(height: 8),
        for (final t in shown)
          Material(
            type: MaterialType.transparency,
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(t.title),
              subtitle: Text(
                [t.workspaceName, dueLabel(t.dueAt, now), if (t.status == 'in_progress') 'En cours'].join(' · '),
              ),
              onTap: t.auditId == null ? null : () => context.push('/audits/${t.auditId}'),
            ),
          ),
        if (tasks.length > shown.length)
          Text('Les autres tâches sont dans les plans d’action de vos audits.', style: theme.textTheme.bodyMedium),
      ],
    );
  }
}

/// Conseils prioritaires pas encore retenus dans un plan, avec un lien vers l'écran Conseils.
class _Priorities extends StatelessWidget {
  const _Priorities({required this.items, required this.names});

  final List<AdviceItem> items;
  final Map<String, String> names;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Text('Conseils prioritaires', style: theme.textTheme.headlineMedium)),
        const SizedBox(height: 8),
        for (final item in items)
          Material(
            type: MaterialType.transparency,
            child: InkWell(
              onTap: () => context.push('/audits/${item.auditId}'),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (item.recommendation.priorityLevel case final level?)
                      StBadge(label: priorityLabels[level] ?? level, tone: priorityTones[level] ?? StTone.neutral),
                    const SizedBox(height: 4),
                    Text(item.recommendation.observation, style: theme.textTheme.bodyLarge),
                    Text(names[item.auditId] ?? '', style: theme.textTheme.bodyMedium),
                  ],
                ),
              ),
            ),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(onPressed: () => context.go('/conseils'), child: const Text('Voir tous les conseils')),
        ),
      ],
    );
  }
}
