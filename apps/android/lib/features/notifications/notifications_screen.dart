import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/services.dart';
import '../../data/notifications.dart';
import '../../data/profiles.dart' show dataErrorMessage;
import '../../design/components.dart';
import '../../design/tokens.g.dart';

const _months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/// Date et heure locales, en français (« 2 déc. 2026 à 08:05 »).
String formatNotificationDate(String iso) {
  final d = DateTime.parse(iso).toLocal();
  String two(int v) => v.toString().padLeft(2, '0');
  return '${d.day} ${_months[d.month - 1]} ${d.year} à ${two(d.hour)}:${two(d.minute)}';
}

/// Centre de notifications (parité Web, ADR-0037) : rappels des tâches à échéance et audits enregistrés après une
/// reconnexion.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _busy = false;
  Object? _error;

  Future<void> _act(Future<void> Function(NotificationRepository repo) action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action(ref.read(servicesProvider).notifications);
      ref
        ..invalidate(notificationsProvider)
        ..invalidate(unreadNotificationsProvider);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final list = ref.watch(notificationsProvider);
    final items = list.value ?? const <AppNotification>[];
    final unread = [
      for (final n in items)
        if (n.unread) n.id,
    ];
    return ListView(
      padding: const EdgeInsets.all(StSpace.screenMargin),
      children: [
        Semantics(header: true, child: Text('Notifications', style: theme.textTheme.headlineMedium)),
        const SizedBox(height: 4),
        Text(
          'Rappels des tâches de vos plans d’action (en retard ou à échéance demain) et audits enregistrés après une '
          'reconnexion.',
          style: theme.textTheme.bodyMedium,
        ),
        if (unread.isNotEmpty) ...[
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: StButton(
              label: 'Tout marquer comme lu',
              variant: StButtonVariant.secondary,
              onPressed: _busy ? null : () => _act((repo) => repo.markRead(unread)),
            ),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(tone: StTone.danger, title: 'Action impossible', message: dataErrorMessage(_error)),
        ],
        const SizedBox(height: 16),
        if (list.isLoading && !list.hasValue)
          const StLoadingState(label: 'Chargement des notifications…')
        else if (list.hasError && !list.hasValue)
          StErrorState(
            title: 'Notifications indisponibles',
            message: dataErrorMessage(list.error),
            onRetry: () => ref.invalidate(notificationsProvider),
          )
        else if (items.isEmpty)
          const StEmptyState(
            icon: LucideIcons.bell,
            title: 'Aucune notification',
            message: 'Les rappels des tâches de vos plans d’action et les audits enregistrés après une reconnexion apparaîtront ici.',
          )
        else
          for (final n in items)
            _NotificationCard(
              notification: n,
              busy: _busy,
              onRead: () => _act((repo) => repo.markRead([n.id])),
              onDismiss: () => _act((repo) => repo.dismiss(n.id)),
            ),
      ],
    );
  }
}

class _NotificationCard extends StatelessWidget {
  const _NotificationCard({
    required this.notification,
    required this.busy,
    required this.onRead,
    required this.onDismiss,
  });

  final AppNotification notification;
  final bool busy;
  final VoidCallback onRead;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final n = notification;
    final icon = switch (n.type) {
      'task_due' => LucideIcons.calendarClock,
      'sync_completed' => LucideIcons.cloudUpload,
      _ => LucideIcons.bell,
    };
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      shape: n.unread
          ? RoundedRectangleBorder(
              side: BorderSide(color: theme.colorScheme.primary),
              borderRadius: BorderRadius.circular(StRadius.card),
            )
          : null,
      child: Padding(
        padding: const EdgeInsets.all(StSpace.cardPadding),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(icon, size: 24),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    header: true,
                    child: Text(
                      n.title,
                      style: theme.textTheme.titleMedium?.copyWith(fontWeight: n.unread ? FontWeight.w600 : null),
                    ),
                  ),
                  if (n.unread) ...[const SizedBox(height: 4), const StBadge(label: 'Non lue', tone: StTone.info)],
                  if (n.body != null) ...[const SizedBox(height: 4), Text(n.body!)],
                  const SizedBox(height: 4),
                  Text(formatNotificationDate(n.createdAt), style: theme.textTheme.bodySmall),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      if (n.workspaceId != null)
                        TextButton(
                          onPressed: () => context.push('/espaces/${n.workspaceId}'),
                          child: const Text('Ouvrir l’espace'),
                        ),
                      if (n.unread)
                        TextButton(
                          onPressed: busy ? null : onRead,
                          child: Text('Marquer comme lue', semanticsLabel: 'Marquer comme lue : ${n.title}'),
                        ),
                      TextButton.icon(
                        onPressed: busy ? null : onDismiss,
                        icon: const Icon(LucideIcons.x),
                        label: Text('Retirer', semanticsLabel: 'Retirer : ${n.title}'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
