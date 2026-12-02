import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../data/geo.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';

/// Accueil connecté. N'annonce que ce qui est disponible ; aucune donnée fictive.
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
  const _WorkspaceCard({required this.workspace, required this.sectorLabel});

  final WorkspaceSummary workspace;
  final String? sectorLabel;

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
            ],
          ),
        ),
      ),
    );
  }
}
