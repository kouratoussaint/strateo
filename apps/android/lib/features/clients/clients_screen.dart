import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/audit_lists.dart';
import '../../data/audits.dart';
import '../../data/geo.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../shell/home_screen.dart';
import '../workspaces/space_form.dart';

/// Portefeuille du Social Media Manager : un espace isolé par client ou prospect (parité avec le Web).
class ClientsScreen extends ConsumerStatefulWidget {
  const ClientsScreen({super.key});

  @override
  ConsumerState<ClientsScreen> createState() => _ClientsScreenState();
}

class _ClientsScreenState extends ConsumerState<ClientsScreen> {
  bool _adding = false;
  bool _archived = false;
  bool _busy = false;
  Object? _error;
  int _formKey = 0;

  Future<void> _add(SetupWorkspaceInput input) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(servicesProvider).workspaces.setup(input);
      ref.invalidate(workspacesProvider);
      if (mounted) {
        setState(() {
          _adding = false;
          _formKey++;
        });
      }
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final workspaces = ref.watch(workspacesProvider);
    final sectors = ref.watch(sectorsProvider).value ?? const <Sector>[];
    final audits = ref.watch(allAuditsProvider).value;
    final latest = audits == null ? null : {for (final a in latestAuditPerWorkspace(audits)) a.summary.workspaceId: a};
    List<String> platformsOf(String workspaceId) => {
      for (final a in audits ?? const <AuditListItem>[])
        if (a.summary.workspaceId == workspaceId && a.summary.platform != null) canonicalPlatform(a.summary.platform!),
    }.toList();
    final clients = (workspaces.value ?? const <WorkspaceSummary>[])
        .where((w) => w.type == WorkspaceType.client || w.type == WorkspaceType.prospect)
        .where((w) => w.archived == _archived)
        .toList();
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Row(
          children: [
            const StIconTile(icon: LucideIcons.users, tone: StHue.pink, size: StTileSize.lg),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(header: true, child: Text('Clients', style: theme.textTheme.headlineLarge)),
            ),
          ],
        ),
        const SizedBox(height: 16),
        if (_adding)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(StSpace.cardPadding),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(header: true, child: Text('Nouveau client', style: theme.textTheme.titleLarge)),
                  const SizedBox(height: 16),
                  SpaceForm(
                    key: ValueKey(_formKey),
                    clients: true,
                    nameLabel: 'Nom du client',
                    submitLabel: 'Ajouter le client',
                    busy: _busy,
                    error: _error,
                    onSubmit: _add,
                    secondary: StButton(
                      label: 'Annuler',
                      variant: StButtonVariant.ghost,
                      expand: true,
                      onPressed: _busy ? null : () => setState(() => _adding = false),
                    ),
                  ),
                ],
              ),
            ),
          )
        else
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Ajouter un client',
              icon: LucideIcons.plus,
              onPressed: () => setState(() => _adding = true),
            ),
          ),
        const SizedBox(height: 16),
        SegmentedButton<bool>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: false, label: Text('Actifs')),
            ButtonSegment(value: true, label: Text('Archivés')),
          ],
          selected: {_archived},
          onSelectionChanged: (s) => setState(() => _archived = s.first),
        ),
        const SizedBox(height: 16),
        if (workspaces.isLoading) const StSkeleton(height: 96),
        if (workspaces.hasError)
          StErrorState(
            title: 'Clients indisponibles',
            message: dataErrorMessage(workspaces.error),
            onRetry: () => ref.invalidate(workspacesProvider),
          ),
        if (workspaces.hasValue && clients.isEmpty)
          Card(
            child: StEmptyState(
              title: _archived ? 'Aucun client archivé' : 'Aucun client actif',
              message: _archived
                  ? 'Les clients archivés apparaîtront ici.'
                  : 'Ajoutez un client ou un prospect pour commencer.',
            ),
          ),
        for (final w in clients)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Card(
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => context.push('/espaces/${w.id}'),
                child: Padding(
                  padding: const EdgeInsets.all(StSpace.cardPadding),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      StWorkspaceAvatar(name: w.name, size: 52),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(w.name, style: theme.textTheme.titleLarge),
                                StBadge(
                                  label: workspaceTypeLabels[w.type]!,
                                  tone: w.type == WorkspaceType.prospect ? StTone.warning : StTone.primary,
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              sectors.where((s) => s.id == w.sectorId).firstOrNull?.label ?? 'Secteur non renseigné',
                              style: theme.textTheme.bodyMedium,
                            ),
                            if (w.city != null || w.country != null)
                              Text(
                                [w.city, countryByCode(w.country)?.label ?? w.country].whereType<String>().join(', '),
                                style: theme.textTheme.bodyMedium,
                              ),
                            if (platformsOf(w.id) case final platforms when platforms.isNotEmpty) ...[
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
                      if (latest?[w.id] case final l?) ...[
                        const SizedBox(width: 8),
                        Semantics(
                          label: latestAuditLine(l),
                          child: StScoreRing(score: l.summary.globalScore, size: 56, decorative: true),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
