import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';

/// Suppression d'un audit de l'historique, après confirmation explicite (irréversible), parité Web.
class DeleteAudit extends ConsumerStatefulWidget {
  const DeleteAudit({super.key, required this.auditId, required this.workspaceId});

  final String auditId;
  final String workspaceId;

  @override
  ConsumerState<DeleteAudit> createState() => _DeleteAuditState();
}

class _DeleteAuditState extends ConsumerState<DeleteAudit> {
  bool _confirming = false;
  bool _busy = false;
  Object? _error;

  Future<void> _delete() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(servicesProvider).audits.remove(widget.auditId);
      ref
        ..invalidate(workspaceAuditsProvider(widget.workspaceId))
        ..invalidate(allAuditsProvider)
        // Les plans de l'audit disparaissent avec lui : tâches de l'accueil relues.
        ..invalidate(openTasksProvider);
      if (mounted) context.go('/espaces/${widget.workspaceId}');
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_confirming) {
      return Align(
        alignment: Alignment.centerLeft,
        child: StButton(
          label: 'Supprimer l’audit',
          icon: LucideIcons.trash2,
          variant: StButtonVariant.ghost,
          onPressed: () => setState(() => _confirming = true),
        ),
      );
    }
    return Semantics(
      container: true,
      label: 'Confirmer la suppression de l’audit',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const StAlert(
            title: 'Supprimer définitivement cet audit ?',
            message:
                'Ses résultats, ses recommandations et le plan d’action créé à partir de lui seront supprimés. '
                'Cette action est irréversible.',
            tone: StTone.warning,
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            StAlert(title: 'Suppression impossible', message: dataErrorMessage(_error), tone: StTone.danger),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              StButton(
                label: 'Supprimer définitivement',
                icon: LucideIcons.trash2,
                variant: StButtonVariant.danger,
                loading: _busy,
                onPressed: _delete,
              ),
              StButton(
                label: 'Annuler',
                variant: StButtonVariant.secondary,
                onPressed: _busy ? null : () => setState(() => _confirming = false),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
