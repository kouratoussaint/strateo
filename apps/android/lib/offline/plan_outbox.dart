import '../app/services.dart';
import '../data/plans.dart';
import 'outbox.dart';
import 'sync.dart';

/// Libellés des états d'une tâche (parité Web).
const taskStatusLabels = {'todo': 'À faire', 'in_progress': 'En cours', 'done': 'Terminée', 'cancelled': 'Abandonnée'};

String _taskLabel(ActionTask task, String status) {
  final title = task.title.length <= 60 ? task.title : task.title.substring(0, 60);
  return 'Tâche « $title » : ${taskStatusLabels[status] ?? status}';
}

/// Création d'un plan (parité Web, ADR-0032) : en ligne, appel direct (idempotent) ; hors connexion ou réseau perdu
/// pendant l'envoi, le plan est conservé sur l'appareil et envoyé au retour du réseau. Renvoie vrai s'il est en attente.
Future<bool> createPlanOrQueue(
  AppServices services, {
  required String userId,
  required Map<String, Object?> plan,
  required bool online,
}) async {
  Future<bool> queue() async {
    final n = (plan['tasks'] as List<Object?>? ?? const []).length;
    await services.outbox.put(
      OutboxEntry(
        id: plan['id']! as String,
        userId: userId,
        workspaceId: plan['workspace_id']! as String,
        kind: 'plan.create',
        payload: plan,
        label: 'Plan d’action · $n ${n > 1 ? 'tâches' : 'tâche'}',
        createdAt: DateTime.now().toUtc().toIso8601String(),
      ),
    );
    return true;
  }

  if (!online) return queue();
  try {
    await services.plans.create(plan);
    return false;
  } on Object catch (e) {
    if (isNetworkError(e)) return queue();
    rethrow;
  }
}

/// Changement d'état d'une tâche conditionné par sa version (ADR-0032). En ligne : appliqué si personne ne l'a
/// modifiée entre-temps, sinon conflit. Hors connexion (ou plan en attente, ou changement déjà en attente pour cette
/// tâche) : mis en attente, un seul changement par tâche ; revenir à l'état du serveur annule l'attente.
Future<({bool queued, int? version})> setTaskStatusOrQueue(
  AppServices services, {
  required String userId,
  required ActionPlan plan,
  required ActionTask task,
  required String status,
  required bool planPending,
  required bool online,
}) async {
  final existing = (await services.outbox.list(userId))
      .where((e) => e.kind == 'task.status' && e.id == task.id)
      .firstOrNull;

  Future<({bool queued, int? version})> queue() async {
    if (existing != null) {
      final sameAsServer = status == task.status && existing.payload['expectedVersion'] == task.version;
      if (existing.status == 'pending' && sameAsServer) {
        await services.outbox.remove(existing.id);
      } else {
        await services.outbox.put(
          existing.copyWith(
            payload: {...existing.payload, 'status': status},
            label: _taskLabel(task, status),
            status: 'pending',
            clearError: true,
          ),
        );
      }
    } else {
      await services.outbox.put(
        OutboxEntry(
          id: task.id,
          userId: userId,
          workspaceId: plan.workspaceId,
          kind: 'task.status',
          payload: {
            'planId': plan.id,
            'auditId': plan.auditId,
            'taskId': task.id,
            'status': status,
            'expectedVersion': task.version,
          },
          label: _taskLabel(task, status),
          createdAt: DateTime.now().toUtc().toIso8601String(),
        ),
      );
    }
    return (queued: true, version: null);
  }

  if (planPending || existing != null || !online) return queue();
  try {
    return (
      queued: false,
      version: await services.plans.setTaskStatus(plan.workspaceId, task.id, status, task.version),
    );
  } on Object catch (e) {
    if (isNetworkError(e)) return queue();
    rethrow;
  }
}

/// Décisions de l'utilisateur sur les opérations de plan refusées par le serveur (ADR-0032).
class PlanOutboxActions {
  const PlanOutboxActions(this._services, this._userId);

  final AppServices _services;
  final String _userId;

  /// Nouvel envoi à l'identique (même identifiant : aucun doublon).
  Future<void> retry(OutboxEntry entry) async {
    await _services.outbox.put(entry.copyWith(status: 'pending', clearError: true));
    await flushOutbox(_services, _userId);
  }

  /// Plan abandonné, avec les changements d'état de ses tâches.
  Future<void> abandonPlan(OutboxEntry entry) async {
    for (final e in await _services.outbox.list(_userId)) {
      if (e.id == entry.id || (e.kind == 'task.status' && e.payload['planId'] == entry.id)) {
        await _services.outbox.remove(e.id);
      }
    }
  }

  /// Conflit : l'utilisateur maintient son choix, appliqué sur la version actuelle de la tâche (relue).
  Future<void> applyMine(OutboxEntry entry, String auditId) async {
    final plan = await _services.plans.forAudit(auditId);
    final current = plan?.tasks.where((t) => t.id == entry.payload['taskId']).firstOrNull;
    if (current == null) {
      // Tâche supprimée entre-temps : plus rien à appliquer.
      await _services.outbox.remove(entry.id);
      return;
    }
    await retry(entry.copyWith(payload: {...entry.payload, 'expectedVersion': current.version}));
  }

  /// Changement abandonné : l'état du serveur reste.
  Future<void> discard(OutboxEntry entry) => _services.outbox.remove(entry.id);
}
