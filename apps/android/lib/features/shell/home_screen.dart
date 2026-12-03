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
import '../../audit/framework.dart';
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
    final framework = ref.watch(frameworkProvider).value;
    final active = [
      for (final w in workspaces.value ?? const <WorkspaceSummary>[])
        if (!w.archived) w,
    ];
    final newAuditPath = !clients && active.length == 1
        ? '/espaces/${active.first.id}/audits/nouveau'
        : (clients ? '/clients' : '/audits');
    List<String> platformsOf(String workspaceId) => {
      for (final a in audits ?? const <AuditListItem>[])
        if (a.summary.workspaceId == workspaceId && a.summary.platform != null) canonicalPlatform(a.summary.platform!),
    }.toList();
    final actions = <_QuickAction>[
      const _QuickAction('/audits', 'Mes audits', LucideIcons.clipboardList, StHue.blue),
      const _QuickAction('/conseils', 'Conseils', LucideIcons.lightbulb, StHue.yellow),
      const _QuickAction('/outils', 'Outils', LucideIcons.wrench, StHue.mint),
      clients
          ? const _QuickAction('/clients', 'Clients', LucideIcons.users, StHue.pink)
          : _QuickAction(
              active.isEmpty ? '/profil' : '/espaces/${active.first.id}',
              'Mon espace',
              LucideIcons.building2,
              StHue.pink,
            ),
      const _QuickAction('/aide', 'Aide', LucideIcons.lifeBuoy, StHue.blue),
      const _QuickAction('/profil', 'Profil', LucideIcons.userRound, StHue.violet),
    ];
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        if (profile.isLoading)
          const Align(alignment: Alignment.centerLeft, child: StSkeleton(width: 220, height: 36))
        else
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Semantics(
                header: true,
                child: Text(
                  name == null || name.isEmpty ? 'Bonjour' : 'Bonjour $name',
                  style: theme.textTheme.headlineLarge,
                ),
              ),
              ExcludeSemantics(child: Text(' 👋', style: theme.textTheme.headlineLarge)),
            ],
          ),
        const SizedBox(height: 4),
        Text('Suivez, analysez et améliorez votre présence digitale.', style: theme.textTheme.bodyMedium),
        const SizedBox(height: 20),
        if (workspaces.value != null && audits != null)
          _Hero(
            clients: clients,
            workspaces: workspaces.value!,
            latest: latest!.values.toList(),
            auditCount: audits.length,
            newAuditPath: newAuditPath,
          )
        else if (!ref.watch(allAuditsProvider).hasError && !workspaces.hasError)
          const StSkeleton(height: 180),
        const SizedBox(height: 16),
        _QuickActions(actions: actions),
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
        if (priorities.isNotEmpty) ...[
          _Priorities(
            items: priorities,
            names: names,
            dimensionOf: (id) => framework == null || id == null ? null : criterionDimension(framework, id),
          ),
          const SizedBox(height: 24),
        ],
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
              platforms: platformsOf(w.id),
            ),
          ),
        if (clients)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(onPressed: () => context.go('/clients'), child: const Text('Gérer mes clients')),
          ),
      ],
    );
  }
}

class _WorkspaceCard extends StatelessWidget {
  const _WorkspaceCard({
    required this.workspace,
    required this.sectorLabel,
    this.showLatest = false,
    this.latest,
    this.platforms = const [],
  });

  /// Réseaux audités de l'espace (pastilles).
  final List<String> platforms;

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
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              StWorkspaceAvatar(name: workspace.name, size: 52),
              const SizedBox(width: 14),
              Expanded(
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
                    if (platforms.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Semantics(
                        label: 'Réseaux audités : ${platforms.join(', ')}',
                        child: Wrap(
                          spacing: 4,
                          children: [for (final p in platforms) StSocialIcon(platform: p, size: 24)],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (latest != null) ...[
                const SizedBox(width: 8),
                StScoreRing(score: latest!.summary.globalScore, size: 56, decorative: true),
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
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            clipBehavior: Clip.antiAlias,
            child: ListTile(
              leading: const StIconTile(
                icon: LucideIcons.circleCheckBig,
                tone: StHue.mint,
                soft: true,
                size: StTileSize.sm,
              ),
              trailing: t.auditId == null ? null : const Icon(LucideIcons.arrowRight, size: 20),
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
  const _Priorities({required this.items, required this.names, required this.dimensionOf});

  final List<AdviceItem> items;
  final Map<String, String> names;
  final String? Function(String? criterionId) dimensionOf;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Text('Conseils prioritaires', style: theme.textTheme.headlineMedium)),
        const SizedBox(height: 8),
        for (final item in items)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => context.push('/audits/${item.auditId}'),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  children: [
                    StIconTile(
                      icon: dimensionVisual(dimensionOf(item.recommendation.criterionId)).$1,
                      tone: dimensionVisual(dimensionOf(item.recommendation.criterionId)).$2,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(item.recommendation.observation, style: theme.textTheme.bodyLarge),
                          const SizedBox(height: 4),
                          if (item.recommendation.priorityLevel case final level?)
                            StBadge(
                              label: priorityLabels[level] ?? level,
                              tone: priorityTones[level] ?? StTone.neutral,
                            ),
                          Text(names[item.auditId] ?? '', style: theme.textTheme.bodyMedium),
                        ],
                      ),
                    ),
                    const Icon(LucideIcons.arrowRight, size: 20),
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

class _QuickAction {
  const _QuickAction(this.path, this.label, this.icon, this.tone);
  final String path;
  final String label;
  final IconData icon;
  final StHue tone;
}

/// Raccourcis de l'accueil : uniquement des écrans existants (fonctions futures masquées), trois par ligne.
class _QuickActions extends StatelessWidget {
  const _QuickActions({required this.actions});

  final List<_QuickAction> actions;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rows = <List<_QuickAction>>[
      for (var i = 0; i < actions.length; i += 3) actions.sublist(i, (i + 3).clamp(0, actions.length)),
    ];
    return Semantics(
      label: 'Raccourcis',
      container: true,
      child: Column(
        children: [
          for (final row in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (var i = 0; i < 3; i++) ...[
                    if (i > 0) const SizedBox(width: 10),
                    Expanded(
                      child: i < row.length
                          ? Card(
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: () => context.go(row[i].path),
                                child: Padding(
                                  padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 6),
                                  child: Column(
                                    children: [
                                      StIconTile(icon: row[i].icon, tone: row[i].tone, size: StTileSize.lg),
                                      const SizedBox(height: 8),
                                      Text(
                                        row[i].label,
                                        textAlign: TextAlign.center,
                                        style: theme.textTheme.bodyMedium?.copyWith(
                                          color: theme.colorScheme.onSurface,
                                          fontWeight: FontWeight.w500,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            )
                          : const SizedBox.shrink(),
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// En-tête de l'accueil (parité Web) : dernier score publié (entreprise) ou portefeuille (clients, audits, moyenne des
/// derniers scores publiés). Sans audit, une illustration et l'invitation à en réaliser un : jamais de chiffre fictif.
class _Hero extends StatelessWidget {
  const _Hero({
    required this.clients,
    required this.workspaces,
    required this.latest,
    required this.auditCount,
    required this.newAuditPath,
  });

  final bool clients;
  final List<WorkspaceSummary> workspaces;
  final List<AuditListItem> latest;
  final int auditCount;
  final String newAuditPath;

  @override
  Widget build(BuildContext context) {
    final active = [
      for (final w in workspaces)
        if (!w.archived) w,
    ];
    final own = clients || active.isEmpty
        ? null
        : latest.where((a) => a.summary.workspaceId == active.first.id).firstOrNull;
    final scores = [
      for (final a in latest)
        if (!a.workspaceArchived && a.summary.globalScore != null) a.summary.globalScore!,
    ];
    final score = clients
        ? (scores.isEmpty ? null : scores.reduce((a, b) => a + b) / scores.length)
        : own?.summary.globalScore;
    final empty = latest.isEmpty;
    const white85 = Color(0xD9FFFFFF);
    return StHero(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            header: true,
            child: Text(
              clients ? 'Mon portefeuille clients' : 'Stratéo Score',
              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: Colors.white),
            ),
          ),
          const SizedBox(height: 6),
          if (clients)
            Text(
              '${active.length} ${active.length > 1 ? 'clients actifs' : 'client actif'} · '
              '$auditCount ${auditCount > 1 ? 'audits' : 'audit'}',
              style: const TextStyle(color: white85),
            )
          else if (own != null)
            Text(
              latestAuditLine(own).replaceFirst('Dernier audit : ', 'Dernier audit · '),
              style: const TextStyle(color: white85),
            ),
          if (empty)
            const Text(
              'Réalisez un premier audit pour découvrir vos forces, vos faiblesses et vos priorités.',
              style: TextStyle(color: white85),
            )
          else if (clients)
            const Text(
              'Moyenne des derniers scores publiés de vos clients actifs.',
              style: TextStyle(color: Color(0xBFFFFFFF), fontSize: 14),
            ),
          const SizedBox(height: 14),
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF3B2BB8)),
            onPressed: () => context.push(newAuditPath),
            icon: const Icon(LucideIcons.clipboardPlus),
            label: Text(empty ? 'Réaliser un audit' : 'Nouvel audit'),
          ),
          const SizedBox(height: 16),
          Center(
            child: empty
                ? const StIllustration(StIllustrationKind.growth, width: 260)
                : Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: const Color(0xCC141B36),
                      boxShadow: [BoxShadow(color: const Color(0xFF59DFBE).withValues(alpha: 0.35), blurRadius: 40)],
                    ),
                    child: StScoreRing(score: score, size: 128, stroke: 12, onDark: true),
                  ),
          ),
        ],
      ),
    );
  }
}
