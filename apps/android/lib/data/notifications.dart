import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';
import 'profiles.dart';

/// Notification créée par le serveur (ADR-0037) : rappel d'une tâche, audit enregistré après reconnexion…
class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.workspaceId,
    required this.readAt,
    required this.createdAt,
  });

  final String id;

  /// task_due, sync_completed, audit_completed, report_ready ou quota_reached.
  final String type;
  final String title;
  final String? body;

  /// Espace concerné, s'il existe encore (lien vers sa fiche).
  final String? workspaceId;
  final String? readAt;
  final String createdAt;

  bool get unread => readAt == null;
}

/// Notifications affichées au plus (les plus récentes).
const notificationsLimit = 100;

abstract interface class NotificationRepository {
  /// Crée les rappels des tâches à échéance (serveur, sans doublon) et renvoie le nombre de non lues ; hors connexion,
  /// compte celles de la copie locale.
  Future<int> refresh();
  Future<List<AppNotification>> list();
  Future<void> markRead(List<String> ids);

  /// Retire une notification : masquée, jamais recréée pour le même événement.
  Future<void> dismiss(String id);

  /// Avis « audit enregistré après reconnexion » pour les audits envoyés par la file d'attente.
  Future<void> recordSyncedAudits(List<String> auditIds);
}

AppNotification notificationFromRow(Map<String, Object?> r) => AppNotification(
  id: r['id']! as String,
  type: r['type']! as String,
  title: r['title']! as String,
  body: r['body'] as String?,
  workspaceId: r['workspace_id'] as String?,
  readAt: r['read_at'] as String?,
  createdAt: r['created_at']! as String,
);

class SupabaseNotificationRepository implements NotificationRepository {
  SupabaseNotificationRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _columns = 'id, type, title, body, workspace_id, read_at, created_at';

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<int> refresh() async {
    try {
      final count = await _client.rpc<Object?>('refresh_notifications');
      if (count is! num) throw const DataError(DataErrorKind.unknown);
      return count.toInt();
    } on Object catch (e) {
      final error = e is DataError ? e : classifyDataError(e);
      if (error.kind != DataErrorKind.network) throw error;
      return (await list()).where((n) => n.unread).length;
    }
  }

  @override
  Future<List<AppNotification>> list() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'notifications',
    shape: _columns,
    fetch: () => _client
        .from('notifications')
        .select(_columns)
        .isFilter('dismissed_at', null)
        .order('created_at', ascending: false)
        .limit(notificationsLimit),
    map: (raw) => [for (final r in rowsOf(raw)) notificationFromRow(r)],
  );

  @override
  Future<void> markRead(List<String> ids) => ids.isEmpty
      ? Future.value()
      : _run(
          () => _client
              .from('notifications')
              .update({'read_at': DateTime.now().toUtc().toIso8601String()})
              .inFilter('id', ids)
              .isFilter('read_at', null),
        );

  @override
  Future<void> dismiss(String id) => _run(
    () => _client.from('notifications').update({'dismissed_at': DateTime.now().toUtc().toIso8601String()}).eq('id', id),
  );

  @override
  Future<void> recordSyncedAudits(List<String> auditIds) => auditIds.isEmpty
      ? Future.value()
      : _run(() => _client.rpc<Object?>('record_synced_audits', params: {'p_audits': auditIds}));
}
