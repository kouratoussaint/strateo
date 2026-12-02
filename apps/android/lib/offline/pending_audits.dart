import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../app/auth_controller.dart';
import '../app/services.dart';
import '../data/profiles.dart';
import '../design/components.dart';
import 'offline_providers.dart';
import 'outbox.dart';
import 'sync.dart';

/// Audits enregistrés sur l'appareil, en attente d'envoi ou refusés par le serveur (parité Web, ADR-0029), pour un
/// espace ou pour tous ([workspaceId] nul, écran Audits).
class PendingAudits extends ConsumerStatefulWidget {
  const PendingAudits({super.key, this.workspaceId});

  final String? workspaceId;

  @override
  ConsumerState<PendingAudits> createState() => _PendingAuditsState();
}

class _PendingAuditsState extends ConsumerState<PendingAudits> {
  String? _busy;

  Future<void> _retry(OutboxEntry e) async {
    final userId = ref.read(authProvider).user?.id;
    if (userId == null) return;
    setState(() => _busy = e.id);
    final services = ref.read(servicesProvider);
    try {
      await services.outbox.put(e.copyWith(status: 'pending', clearError: true));
      final result = await flushOutbox(services, userId);
      if (result.sent > 0) {
        final id = widget.workspaceId;
        if (id == null) {
          ref.invalidate(workspaceAuditsProvider);
        } else {
          ref.invalidate(workspaceAuditsProvider(id));
        }
        ref.invalidate(allAuditsProvider);
      }
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final entries = [
      for (final e in ref.watch(outboxEntriesProvider).value ?? const <OutboxEntry>[])
        if ((widget.workspaceId == null || e.workspaceId == widget.workspaceId) && e.kind == 'audit.save') e,
    ];
    if (entries.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(header: true, child: Text('Sur cet appareil', style: theme.textTheme.titleMedium)),
        const SizedBox(height: 8),
        for (final e in entries)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(e.label, style: theme.textTheme.bodyLarge),
                const SizedBox(height: 4),
                if (e.status == 'pending') ...[
                  const StBadge(label: 'En attente d’envoi', tone: StTone.info),
                  const SizedBox(height: 4),
                  Text(
                    'Il sera envoyé automatiquement dès que la connexion le permettra.',
                    style: theme.textTheme.bodyMedium,
                  ),
                ] else ...[
                  const StBadge(label: 'Envoi refusé', tone: StTone.danger),
                  const SizedBox(height: 8),
                  StAlert(
                    tone: StTone.danger,
                    title: 'Le serveur a refusé cet audit',
                    message: dataErrorMessage(
                      DataError(
                        DataErrorKind.values.where((k) => k.name == e.error).firstOrNull ?? DataErrorKind.unknown,
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 12,
                    runSpacing: 8,
                    children: [
                      StButton(
                        label: 'Réessayer',
                        icon: LucideIcons.refreshCw,
                        variant: StButtonVariant.secondary,
                        loading: _busy == e.id,
                        onPressed: () => _retry(e),
                      ),
                      StButton(
                        label: 'Abandonner cet audit',
                        icon: LucideIcons.trash2,
                        variant: StButtonVariant.ghost,
                        onPressed: () => ref.read(servicesProvider).outbox.remove(e.id),
                      ),
                    ],
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}
