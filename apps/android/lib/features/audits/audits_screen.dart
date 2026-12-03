import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../audit/draft.dart';
import '../../data/audit_lists.dart';
import '../../data/audits.dart';
import '../../data/profiles.dart';
import '../../data/workspaces.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../offline/pending_audits.dart';
import '../shell/app_shell.dart' show managesClients;
import 'audit_tile.dart';

final _typeOptions = <FilterOption>[
  (value: '', label: 'Tous les types'),
  for (final e in auditTypeLabels.entries) (value: e.key, label: e.value),
];

String _newAuditPath(String workspaceId) => '/espaces/$workspaceId/audits/nouveau';

/// Liste de choix « tous / … » (valeur vide = tous) ; [resetKey] la remet à zéro quand les filtres sont effacés.
Widget filterDropdown({
  required String label,
  required String value,
  required List<FilterOption> options,
  required ValueChanged<String> onChanged,
  required int resetKey,
}) => Padding(
  padding: const EdgeInsets.only(bottom: 12),
  child: DropdownButtonFormField<String>(
    key: ValueKey('$label-$resetKey'),
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final o in options)
        DropdownMenuItem(
          value: o.value,
          child: Text(o.label, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (v) => onChanged(v ?? ''),
  ),
);

/// Tous les audits des espaces de l'utilisateur, filtrables par espace et par type (parité Web, ADR-0041).
class AuditsScreen extends ConsumerStatefulWidget {
  const AuditsScreen({super.key});

  @override
  ConsumerState<AuditsScreen> createState() => _AuditsScreenState();
}

class _AuditsScreenState extends ConsumerState<AuditsScreen> {
  AuditFilters _filters = const AuditFilters();
  int _reset = 0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final audits = ref.watch(allAuditsProvider);
    final workspaces = ref.watch(workspacesProvider);
    final clients = managesClients(ref.watch(profileProvider).value?.accountMode);
    final list = audits.value;
    final shown = list == null ? const <AuditListItem>[] : filterAudits(list, _filters);
    final workspaceOptions = workspaceFilterOptions(list ?? const []);
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Row(
          children: [
            const StIconTile(icon: LucideIcons.clipboardList, tone: StHue.blue, size: StTileSize.lg),
            const SizedBox(width: 12),
            Expanded(
              child: Semantics(header: true, child: Text('Audits', style: theme.textTheme.headlineLarge)),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          'Les audits de vos espaces, du plus récent au plus ancien. Chacun reste consultable et comparable.',
          style: theme.textTheme.bodyMedium,
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(StSpace.cardPadding),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Semantics(header: true, child: Text('Lancer un audit', style: theme.textTheme.titleLarge)),
                const SizedBox(height: 12),
                switch (workspaces) {
                  AsyncValue(:final value?) => _NewAudit(
                    active: [
                      for (final w in value)
                        if (!w.archived) w,
                    ],
                    clients: clients,
                  ),
                  AsyncValue(hasError: true) => StAlert(
                    tone: StTone.danger,
                    title: 'Espaces indisponibles',
                    message: dataErrorMessage(workspaces.error),
                  ),
                  _ => const StLoadingState(label: 'Chargement des espaces…'),
                },
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        Semantics(header: true, child: Text('Audits réalisés', style: theme.textTheme.titleLarge)),
        const SizedBox(height: 8),
        const PendingAudits(),
        if (audits.isLoading && list == null) const StLoadingState(label: 'Chargement des audits…'),
        if (audits.hasError && list == null)
          StErrorState(
            title: 'Audits indisponibles',
            message: dataErrorMessage(audits.error),
            onRetry: () => ref.invalidate(allAuditsProvider),
          ),
        if (list != null && list.isEmpty)
          const StEmptyState(
            illustration: StIllustration(StIllustrationKind.emptyFolder, width: 200),
            title: 'Aucun audit pour l’instant',
            message:
                'Un audit analyse les données que vous fournissez (profil, publications, statistiques) et en tire un '
                'score et des conseils justifiés.',
          ),
        if (list != null && list.isNotEmpty) ...[
          if (workspaceOptions.length > 2)
            filterDropdown(
              label: 'Espace',
              value: _filters.workspaceId,
              options: workspaceOptions,
              resetKey: _reset,
              onChanged: (v) => setState(() => _filters = _filters.copyWith(workspaceId: v)),
            ),
          filterDropdown(
            label: 'Type d’audit',
            value: _filters.type,
            options: _typeOptions,
            resetKey: _reset,
            onChanged: (v) => setState(() => _filters = _filters.copyWith(type: v)),
          ),
          Semantics(
            liveRegion: true,
            child: Text(
              shown.isEmpty
                  ? 'Aucun audit ne correspond à ces filtres.'
                  : '${shown.length} audit${shown.length > 1 ? 's' : ''}${_filters.active ? ' correspondant aux filtres' : ''}',
              style: theme.textTheme.bodyMedium,
            ),
          ),
          if (shown.isEmpty && _filters.active)
            Align(
              alignment: Alignment.centerLeft,
              child: StButton(
                label: 'Effacer les filtres',
                variant: StButtonVariant.secondary,
                onPressed: () => setState(() {
                  _filters = const AuditFilters();
                  _reset++;
                }),
              ),
            ),
          for (final a in shown)
            AuditTile(audit: a.summary, workspaceName: a.workspaceName, workspaceArchived: a.workspaceArchived),
          if (list.length >= auditsListMax)
            Text(
              'Seuls les $auditsListMax audits les plus récents sont listés ici ; l’historique de chaque espace reste sur '
              'sa fiche.',
              style: theme.textTheme.bodyMedium,
            ),
        ],
      ],
    );
  }
}

/// Lancement : directement s'il n'y a qu'un espace actif, après le choix de l'espace sinon.
class _NewAudit extends StatefulWidget {
  const _NewAudit({required this.active, required this.clients});

  final List<WorkspaceSummary> active;
  final bool clients;

  @override
  State<_NewAudit> createState() => _NewAuditState();
}

class _NewAuditState extends State<_NewAudit> {
  String? _choice;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final active = widget.active;
    if (active.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Aucun espace actif à auditer.', style: theme.textTheme.bodyMedium),
          const SizedBox(height: 8),
          if (widget.clients)
            StButton(
              label: 'Ajouter un client',
              variant: StButtonVariant.secondary,
              onPressed: () => context.go('/clients'),
            )
          else
            Text('Réactivez votre espace depuis sa fiche pour lancer un audit.', style: theme.textTheme.bodyMedium),
        ],
      );
    }
    if (active.length == 1) {
      final only = active.single;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          StButton(
            label: 'Nouvel audit',
            icon: LucideIcons.filePlus2,
            onPressed: () => context.push(_newAuditPath(only.id)),
          ),
          const SizedBox(height: 8),
          Text('Pour l’espace ${only.name}.', style: theme.textTheme.bodyMedium),
        ],
      );
    }
    final selected = active.any((w) => w.id == _choice) ? _choice! : active.first.id;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        DropdownButtonFormField<String>(
          initialValue: selected,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Espace à auditer'),
          items: [
            for (final w in active)
              DropdownMenuItem(
                value: w.id,
                child: Text(w.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: (v) => setState(() => _choice = v),
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Nouvel audit',
            icon: LucideIcons.filePlus2,
            onPressed: () => context.push(_newAuditPath(selected)),
          ),
        ),
      ],
    );
  }
}
