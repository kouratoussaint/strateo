import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/profiles.dart';
import '../../data/workspace_detail.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';

/// Suppression d'un espace par son propriétaire, confirmée par la saisie du nom exact (parité Web, ADR-0027).
class DeleteWorkspace extends ConsumerStatefulWidget {
  const DeleteWorkspace({super.key, required this.w});

  final WorkspaceDetail w;

  @override
  ConsumerState<DeleteWorkspace> createState() => _DeleteWorkspaceState();
}

class _DeleteWorkspaceState extends ConsumerState<DeleteWorkspace> {
  final _controller = TextEditingController();
  bool _busy = false;
  Object? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _delete() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(servicesProvider).account.deleteWorkspace(widget.w.id, _controller.text);
      ref.invalidate(workspacesProvider);
      if (mounted) context.go('/');
    } on Object catch (e) {
      if (mounted) {
        setState(() {
          _error = e;
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.w.role != MemberRole.owner) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(header: true, child: Text('Supprimer l’espace', style: theme.textTheme.titleLarge)),
            const SizedBox(height: 8),
            const Text(
              'Supprime définitivement l’espace, ses audits, plans d’action, fichiers et accès. Archivez-le plutôt si vous '
              'souhaitez le garder en lecture seule.',
            ),
            const SizedBox(height: 12),
            StTextField(
              label: 'Saisissez le nom exact de l’espace',
              controller: _controller,
              onChanged: (_) => setState(() {}),
            ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              StAlert(title: 'Suppression impossible', message: dataErrorMessage(_error), tone: StTone.danger),
            ],
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              child: StButton(
                label: 'Supprimer définitivement l’espace',
                icon: LucideIcons.trash2,
                variant: StButtonVariant.danger,
                loading: _busy,
                onPressed: _controller.text == widget.w.name ? _delete : null,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
