import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/services.dart';
import '../../audit/plan.dart';
import '../../data/audits.dart';
import '../../data/ids.dart';
import '../../data/plans.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../audits/audit_labels.dart';

const taskStatusLabels = {'todo': 'À faire', 'in_progress': 'En cours', 'done': 'Terminée', 'cancelled': 'Abandonnée'};

String _plural(int n, String word) => n > 1 ? '${word}s' : word;

/// Plan d'action d'un audit (parité Web, ADR-0023) : création depuis les recommandations, puis suivi des tâches.
class PlanSection extends ConsumerWidget {
  const PlanSection({super.key, required this.audit, required this.editable});

  final AuditDetail audit;
  final bool editable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final plan = ref.watch(planForAuditProvider(audit.summary.id));
    return switch (plan) {
      AsyncValue(hasError: true) => StAlert(
        title: 'Plan indisponible',
        message: dataErrorMessage(plan.error),
        tone: StTone.danger,
      ),
      AsyncValue(:final value?) => _Tasks(plan: value, auditId: audit.summary.id, editable: editable),
      AsyncValue(hasValue: true) =>
        editable ? _CreatePlan(audit: audit) : const Text('Aucun plan d’action pour cet audit.'),
      _ => const StLoadingState(label: 'Chargement du plan…'),
    };
  }
}

class _CreatePlan extends ConsumerStatefulWidget {
  const _CreatePlan({required this.audit});

  final AuditDetail audit;

  @override
  ConsumerState<_CreatePlan> createState() => _CreatePlanState();
}

class _CreatePlanState extends ConsumerState<_CreatePlan> {
  late final Set<String> _selected = {for (final r in widget.audit.recommendations) r.id};
  // Identifiants fixés avant le premier envoi : une nouvelle tentative ne crée pas de doublon.
  final String _planId = uuidV4();
  late final Map<String, String> _taskIds = {for (final r in widget.audit.recommendations) r.id: uuidV4()};
  final DateTime _now = DateTime.now();
  bool _busy = false;
  Object? _error;

  Future<void> _create() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    final a = widget.audit;
    try {
      await ref
          .read(servicesProvider)
          .plans
          .create(
            planFromRecommendations(
              planId: _planId,
              workspaceId: a.summary.workspaceId,
              auditId: a.summary.id,
              recommendations: a.recommendations,
              selected: _selected,
              now: _now,
              taskId: (id) => _taskIds[id] ?? uuidV4(),
            ),
          );
      ref.read(feedbackProvider).success();
      ref
        ..invalidate(planForAuditProvider(a.summary.id))
        ..invalidate(auditProvider(a.summary.id));
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final recs = widget.audit.recommendations;
    if (recs.isEmpty) return const Text('Aucune recommandation à transformer en tâches pour cet audit.');
    final n = _selected.length;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Choisissez les recommandations à suivre. Chacune devient une tâche avec une échéance selon sa priorité.',
        ),
        const SizedBox(height: 8),
        for (final r in recs)
          CheckboxListTile(
            value: _selected.contains(r.id),
            onChanged: _busy ? null : (v) => setState(() => v == true ? _selected.add(r.id) : _selected.remove(r.id)),
            controlAffinity: ListTileControlAffinity.leading,
            contentPadding: EdgeInsets.zero,
            title: Text(r.observation),
            subtitle: r.priorityLevel == null ? null : Text(priorityLabels[r.priorityLevel] ?? r.priorityLevel!),
          ),
        if (_error != null) ...[
          const SizedBox(height: 8),
          StAlert(
            title: 'Création impossible',
            message: '${dataErrorMessage(_error)} Vous pouvez réessayer sans risque de doublon.',
            tone: StTone.danger,
          ),
        ],
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: StButton(
            label: 'Créer le plan ($n ${_plural(n, 'tâche')})',
            icon: LucideIcons.listChecks,
            loading: _busy,
            onPressed: n == 0 ? null : _create,
          ),
        ),
      ],
    );
  }
}

class _Tasks extends ConsumerStatefulWidget {
  const _Tasks({required this.plan, required this.auditId, required this.editable});

  final ActionPlan plan;
  final String auditId;
  final bool editable;

  @override
  ConsumerState<_Tasks> createState() => _TasksState();
}

class _TasksState extends ConsumerState<_Tasks> {
  /// États affichés immédiatement, en attente de confirmation par le serveur.
  final Map<String, String> _pending = {};
  Object? _error;

  Future<void> _setStatus(ActionTask task, String status) async {
    setState(() {
      _pending[task.id] = status;
      _error = null;
    });
    try {
      await ref.read(servicesProvider).plans.setTaskStatus(widget.plan.workspaceId, task.id, status);
      if (status == 'done') ref.read(feedbackProvider).success();
      ref.invalidate(planForAuditProvider(widget.auditId));
      await ref.read(planForAuditProvider(widget.auditId).future);
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) setState(() => _pending.remove(task.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tasks = [for (final t in widget.plan.tasks) _pending.containsKey(t.id) ? t.withStatus(_pending[t.id]!) : t];
    final (:done, :total) = planProgress(tasks);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          '${widget.plan.title} : $done ${_plural(done, 'tâche')} ${_plural(done, 'terminée')} sur $total',
          style: theme.textTheme.bodyLarge,
        ),
        const SizedBox(height: 8),
        Semantics(
          label: 'Avancement du plan',
          value: '$done sur $total',
          excludeSemantics: true,
          child: LinearProgressIndicator(value: total == 0 ? 0 : done / total, minHeight: 8),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          StAlert(title: 'Modification impossible', message: dataErrorMessage(_error), tone: StTone.danger),
        ],
        const SizedBox(height: 12),
        for (final t in tasks)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (t.priorityLevel != null)
                  StBadge(
                    label: priorityLabels[t.priorityLevel] ?? t.priorityLevel!,
                    tone: priorityTones[t.priorityLevel] ?? StTone.neutral,
                  ),
                const SizedBox(height: 4),
                Text(
                  t.title,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    decoration: t.status == 'done' ? TextDecoration.lineThrough : null,
                  ),
                ),
                if (t.description != null) Text(t.description!),
                if (t.dueAt != null) Text('Échéance : ${formatIsoDate(t.dueAt!)}', style: theme.textTheme.bodyMedium),
                const SizedBox(height: 8),
                if (widget.editable)
                  DropdownButtonFormField<String>(
                    key: ValueKey('${t.id}-${t.status}'),
                    initialValue: t.status,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: 'État de la tâche « ${_cut(t.title, 40)} »'),
                    items: [
                      for (final s in taskStatuses) DropdownMenuItem(value: s, child: Text(taskStatusLabels[s]!)),
                    ],
                    onChanged: (v) {
                      if (v != null && v != t.status) _setStatus(t, v);
                    },
                  )
                else
                  StBadge(label: taskStatusLabels[t.status] ?? t.status),
              ],
            ),
          ),
      ],
    );
  }
}

String _cut(String s, int max) => s.length <= max ? s : s.substring(0, max);
