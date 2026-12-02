import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/auth_controller.dart';
import '../../app/feedback.dart';
import '../../app/services.dart';
import '../../audit/framework.dart';
import '../../audit/plan.dart';
import '../../data/audits.dart';
import '../../data/ids.dart';
import '../../data/plans.dart';
import '../../data/profiles.dart';
import '../../design/components.dart';
import '../../design/tokens.g.dart';
import '../../offline/offline_providers.dart';
import '../../offline/outbox.dart';
import '../../offline/plan_outbox.dart';
import '../audits/audit_labels.dart';

DataError _refusal(OutboxEntry e) =>
    DataError(DataErrorKind.values.where((k) => k.name == e.error).firstOrNull ?? DataErrorKind.unknown);

String _plural(int n, String word) => n > 1 ? '${word}s' : word;

/// Plan d'action d'un audit (parité Web, ADR-0023, ADR-0032) : création depuis les recommandations, puis suivi des
/// tâches, hors connexion compris.
class PlanSection extends ConsumerWidget {
  const PlanSection({super.key, required this.audit, required this.editable});

  final AuditDetail audit;
  final bool editable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auditId = audit.summary.id;
    final plan = ref.watch(planForAuditProvider(auditId));
    final entries = ref.watch(outboxEntriesProvider).value ?? const <OutboxEntry>[];
    final planEntry = entries.where((e) => e.kind == 'plan.create' && e.payload['audit_id'] == auditId).firstOrNull;
    final taskEntries = {
      for (final e in entries)
        if (e.kind == 'task.status' && e.payload['auditId'] == auditId) e.payload['taskId']! as String: e,
    };
    if (plan case AsyncValue(:final value?)) {
      return _Tasks(plan: value, auditId: auditId, editable: editable, planPending: false, taskEntries: taskEntries);
    }
    if (planEntry != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _PendingPlanBanner(entry: planEntry),
          const SizedBox(height: 12),
          _Tasks(
            plan: planFromPayload(planEntry.payload),
            auditId: auditId,
            editable: editable,
            planPending: true,
            taskEntries: taskEntries,
          ),
        ],
      );
    }
    return switch (plan) {
      AsyncValue(hasError: true) => StAlert(
        title: 'Plan indisponible',
        message: dataErrorMessage(plan.error),
        tone: StTone.danger,
      ),
      AsyncValue(hasValue: true) =>
        editable ? _CreatePlan(audit: audit) : const Text('Aucun plan d’action pour cet audit.'),
      _ => const StLoadingState(label: 'Chargement du plan…'),
    };
  }
}

/// Plan enregistré sur l'appareil : en attente d'envoi, ou refusé (décision de l'utilisateur).
class _PendingPlanBanner extends ConsumerWidget {
  const _PendingPlanBanner({required this.entry});

  final OutboxEntry entry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (entry.status == 'pending') {
      return const StAlert(
        title: 'Plan enregistré sur cet appareil',
        message: 'Il sera envoyé dès le retour du réseau, avec les changements d’état de ses tâches.',
      );
    }
    final userId = ref.watch(authProvider).user?.id ?? '';
    final actions = PlanOutboxActions(ref.read(servicesProvider), userId);
    return StAlert(
      title: 'Envoi du plan refusé',
      message: dataErrorMessage(_refusal(entry)),
      tone: StTone.danger,
      action: Wrap(
        spacing: 12,
        runSpacing: 8,
        children: [
          StButton(label: 'Réessayer', variant: StButtonVariant.secondary, onPressed: () => actions.retry(entry)),
          StButton(
            label: 'Abandonner ce plan',
            variant: StButtonVariant.ghost,
            onPressed: () => actions.abandonPlan(entry),
          ),
        ],
      ),
    );
  }
}

class _CreatePlan extends ConsumerStatefulWidget {
  const _CreatePlan({required this.audit});

  final AuditDetail audit;

  @override
  ConsumerState<_CreatePlan> createState() => _CreatePlanState();
}

class _CreatePlanState extends ConsumerState<_CreatePlan> {
  // Pré-cochées : les priorités hautes et très hautes seulement (ADR-0054) ; le reste se choisit.
  late final Set<String> _selected = {
    for (final r in widget.audit.recommendations)
      if (r.priorityLevel == 'very_high' || r.priorityLevel == 'high') r.id,
  };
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
      final queued = await createPlanOrQueue(
        ref.read(servicesProvider),
        userId: ref.read(authProvider).user?.id ?? '',
        online: ref.read(onlineProvider),
        plan: planFromRecommendations(
          planId: _planId,
          workspaceId: a.summary.workspaceId,
          auditId: a.summary.id,
          recommendations: a.recommendations,
          selected: _selected,
          now: _now,
          taskId: (id) => _taskIds[id] ?? uuidV4(),
          criterionLabel: switch (ref.read(frameworkProvider).value) {
            final f? => (id) => criterionLabel(f, id),
            null => null,
          },
        ),
      );
      ref.read(feedbackProvider).success();
      if (queued) {
        ref.invalidate(outboxEntriesProvider);
        await ref.read(outboxEntriesProvider.future);
        return;
      }
      ref
        ..invalidate(planForAuditProvider(a.summary.id))
        ..invalidate(auditProvider(a.summary.id))
        // Les recommandations retenues passent à « acceptée » (écran Conseils) ; nouvelles tâches à l'accueil.
        ..invalidate(adviceProvider)
        ..invalidate(openTasksProvider);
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
          'Choisissez les recommandations à suivre (les priorités hautes sont pré-cochées). Chacune devient une tâche '
          'avec une échéance selon sa priorité.',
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
  const _Tasks({
    required this.plan,
    required this.auditId,
    required this.editable,
    required this.planPending,
    required this.taskEntries,
  });

  final ActionPlan plan;
  final String auditId;
  final bool editable;

  /// Plan pas encore envoyé : les changements d'état suivent sa création dans la file d'attente.
  final bool planPending;

  /// Changements d'état en attente (ou refusés) sur l'appareil, par tâche.
  final Map<String, OutboxEntry> taskEntries;

  @override
  ConsumerState<_Tasks> createState() => _TasksState();
}

class _TasksState extends ConsumerState<_Tasks> {
  /// États en cours d'envoi, affichés immédiatement.
  final Map<String, String> _sending = {};
  Object? _error;

  PlanOutboxActions get _actions =>
      PlanOutboxActions(ref.read(servicesProvider), ref.read(authProvider).user?.id ?? '');

  Future<void> _setStatus(ActionTask task, String status) async {
    setState(() {
      _sending[task.id] = status;
      _error = null;
    });
    try {
      final result = await setTaskStatusOrQueue(
        ref.read(servicesProvider),
        userId: ref.read(authProvider).user?.id ?? '',
        plan: widget.plan,
        task: task,
        status: status,
        planPending: widget.planPending,
        online: ref.read(onlineProvider),
      );
      if (status == 'done') ref.read(feedbackProvider).success();
      if (result.queued) {
        ref.invalidate(outboxEntriesProvider);
        await ref.read(outboxEntriesProvider.future);
      } else {
        ref
          ..invalidate(planForAuditProvider(widget.auditId))
          ..invalidate(openTasksProvider);
        await ref.read(planForAuditProvider(widget.auditId).future);
      }
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
      // Conflit ou refus : la version à jour est relue.
      ref.invalidate(planForAuditProvider(widget.auditId));
      await ref.read(planForAuditProvider(widget.auditId).future).catchError((Object _) => null);
    } finally {
      if (mounted) setState(() => _sending.remove(task.id));
    }
  }

  Future<void> _decide(Future<void> Function() action) async {
    await action();
    ref
      ..invalidate(outboxEntriesProvider)
      ..invalidate(planForAuditProvider(widget.auditId))
      ..invalidate(auditProvider(widget.auditId))
      ..invalidate(adviceProvider)
      ..invalidate(openTasksProvider);
  }

  /// État affiché : changement en cours d'envoi, sinon changement en attente sur l'appareil, sinon état du serveur.
  String _statusOf(ActionTask t) =>
      _sending[t.id] ?? (widget.taskEntries[t.id]?.payload['status'] as String?) ?? t.status;

  Widget _decision(ActionTask t, OutboxEntry change) {
    if (change.error == DataErrorKind.conflict.name) {
      final mine = change.payload['status']! as String;
      return StAlert(
        title: 'Modifiée ailleurs entre-temps',
        message:
            'État actuel : ${taskStatusLabels[t.status] ?? t.status}. '
            'Votre choix fait sur cet appareil : ${taskStatusLabels[mine] ?? mine}.',
        tone: StTone.warning,
        action: Wrap(
          spacing: 12,
          runSpacing: 8,
          children: [
            StButton(
              label: 'Appliquer mon choix',
              variant: StButtonVariant.secondary,
              onPressed: () => _decide(() => _actions.applyMine(change, widget.auditId)),
            ),
            StButton(
              label: 'Garder l’état actuel',
              variant: StButtonVariant.ghost,
              onPressed: () => _decide(() => _actions.discard(change)),
            ),
          ],
        ),
      );
    }
    return StAlert(
      title: 'Modification refusée',
      message: dataErrorMessage(_refusal(change)),
      tone: StTone.danger,
      action: Wrap(
        spacing: 12,
        runSpacing: 8,
        children: [
          StButton(
            label: 'Réessayer',
            variant: StButtonVariant.secondary,
            onPressed: () => _decide(() => _actions.retry(change)),
          ),
          StButton(
            label: 'Abandonner ce changement',
            variant: StButtonVariant.ghost,
            onPressed: () => _decide(() => _actions.discard(change)),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tasks = widget.plan.tasks;
    final (:done, :total) = planProgress([for (final t in tasks) t.withStatus(_statusOf(t))]);
    final error = _error;
    final conflict = error is DataError && error.kind == DataErrorKind.conflict;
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
          // Remplissage en 500 ms (token « chart », ADR-0051), puis à chaque changement ; immédiat si réduit.
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: total == 0 ? 0 : done / total),
            duration: stDuration(context, StMotion.chart),
            curve: Curves.easeOut,
            builder: (context, value, _) => LinearProgressIndicator(value: value, minHeight: 8),
          ),
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          StAlert(
            title: conflict ? 'Tâche modifiée entre-temps' : 'Modification impossible',
            message: conflict
                ? '${dataErrorMessage(error)} Choisissez à nouveau son état si nécessaire.'
                : dataErrorMessage(error),
            tone: conflict ? StTone.warning : StTone.danger,
          ),
        ],
        const SizedBox(height: 12),
        for (final t in tasks)
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    if (t.priorityLevel != null)
                      StBadge(
                        label: priorityLabels[t.priorityLevel] ?? t.priorityLevel!,
                        tone: priorityTones[t.priorityLevel] ?? StTone.neutral,
                      ),
                    if (widget.taskEntries[t.id]?.status == 'pending')
                      const StBadge(label: 'En attente d’envoi', tone: StTone.warning),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  t.title,
                  style: theme.textTheme.bodyLarge?.copyWith(
                    decoration: _statusOf(t) == 'done' ? TextDecoration.lineThrough : null,
                  ),
                ),
                if (t.description != null) Text(t.description!),
                if (t.dueAt != null) Text('Échéance : ${formatIsoDate(t.dueAt!)}', style: theme.textTheme.bodyMedium),
                if (widget.taskEntries[t.id] case final change? when change.status == 'failed') ...[
                  const SizedBox(height: 8),
                  _decision(t, change),
                ],
                const SizedBox(height: 8),
                if (widget.editable)
                  DropdownButtonFormField<String>(
                    key: ValueKey('${t.id}-${_statusOf(t)}'),
                    initialValue: _statusOf(t),
                    isExpanded: true,
                    decoration: InputDecoration(labelText: 'État de la tâche « ${_cut(t.title, 40)} »'),
                    items: [
                      for (final s in taskStatuses) DropdownMenuItem(value: s, child: Text(taskStatusLabels[s]!)),
                    ],
                    onChanged: (v) {
                      if (v != null && v != _statusOf(t)) _setStatus(t, v);
                    },
                  )
                else
                  StBadge(label: taskStatusLabels[_statusOf(t)] ?? _statusOf(t)),
              ],
            ),
          ),
      ],
    );
  }
}

String _cut(String s, int max) => s.length <= max ? s : s.substring(0, max);
