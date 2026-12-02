import '../app/services.dart';
import '../data/profiles.dart';
import 'outbox.dart';

Future<void> _run(AppServices services, OutboxEntry entry) async {
  switch (entry.kind) {
    case 'audit.save':
      await services.audits.save(entry.payload);
    case 'plan.create':
      await services.plans.create(entry.payload);
    case 'task.status':
      final p = entry.payload;
      await services.plans.setTaskStatus(
        entry.workspaceId,
        p['taskId']! as String,
        p['status']! as String,
        (p['expectedVersion']! as num).toInt(),
      );
    default:
      throw const DataError(DataErrorKind.invalid);
  }
}

class SyncResult {
  const SyncResult(this.sent, this.failed, {required this.offline});
  final int sent;
  final int failed;
  final bool offline;
}

/// Envoie les opérations en attente du compte, dans l'ordre (mêmes règles que le Web, ADR-0029) : réseau absent ou
/// erreur passagère → arrêt, tout reste en attente ; refus du serveur → échec, en attente d'une décision.
Future<SyncResult> flushOutbox(AppServices services, String userId) async {
  var sent = 0;
  var failed = 0;
  final audits = <String>[];
  Future<SyncResult> done({required bool offline}) async {
    // Avis « audit enregistré après reconnexion » (ADR-0037) : au mieux, sans bloquer la synchronisation.
    if (audits.isNotEmpty) {
      try {
        await services.notifications.recordSyncedAudits(audits);
      } on Object {
        // l'avis n'est qu'une commodité : la synchronisation reste réussie
      }
    }
    return SyncResult(sent, failed, offline: offline);
  }

  for (final entry in await services.outbox.list(userId)) {
    if (entry.status != 'pending') continue;
    try {
      await _run(services, entry);
      await services.outbox.remove(entry.id);
      sent++;
      if (entry.kind == 'audit.save') {
        if (entry.payload['id'] case final String id) audits.add(id);
      }
    } on DataError catch (e) {
      if (e.kind == DataErrorKind.network) return done(offline: true);
      if (e.kind == DataErrorKind.unknown) {
        await services.outbox.put(entry.copyWith(attempts: entry.attempts + 1));
        return done(offline: true);
      }
      await services.outbox.put(entry.copyWith(attempts: entry.attempts + 1, status: 'failed', error: e.kind.name));
      failed++;
    } on Object {
      await services.outbox.put(entry.copyWith(attempts: entry.attempts + 1));
      return done(offline: true);
    }
  }
  return done(offline: false);
}

bool isNetworkError(Object e) => e is DataError && e.kind == DataErrorKind.network;
