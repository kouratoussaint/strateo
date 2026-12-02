import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../app/auth_controller.dart';
import '../app/feedback.dart';
import '../app/services.dart';
import 'outbox.dart';
import 'sync.dart';

/// Réseau disponible (réglage de l'appareil, mis à jour en direct).
class OnlineController extends Notifier<bool> {
  @override
  bool build() {
    final network = ref.watch(servicesProvider).network;
    final sub = network.changes.listen((v) => state = v);
    ref.onDispose(sub.cancel);
    network.isOnline().then((v) {
      if (ref.mounted) state = v;
    });
    return true;
  }
}

final onlineProvider = NotifierProvider<OnlineController, bool>(OnlineController.new);

/// Opérations en attente du compte connecté, relues à chaque changement de la file.
final outboxEntriesProvider = FutureProvider<List<OutboxEntry>>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return const [];
  final store = ref.watch(servicesProvider).outbox;
  final sub = store.changes.listen((_) => ref.invalidateSelf());
  ref.onDispose(sub.cancel);
  return store.list(userId);
});

/// Synchronisation de la file (parité Web, ADR-0029) : au démarrage, au retour du réseau, au retour au premier plan
/// et toutes les 60 s ; une seule à la fois.
class OutboxSync extends ConsumerStatefulWidget {
  const OutboxSync({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<OutboxSync> createState() => _OutboxSyncState();
}

class _OutboxSyncState extends ConsumerState<OutboxSync> with WidgetsBindingObserver {
  Timer? _timer;
  bool _running = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _timer = Timer.periodic(const Duration(seconds: 60), (_) => _sync());
    WidgetsBinding.instance.addPostFrameCallback((_) => _sync());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sync();
  }

  Future<void> _sync() async {
    if (_running || !mounted) return;
    final userId = ref.read(authProvider).user?.id;
    if (userId == null || !ref.read(onlineProvider)) return;
    _running = true;
    try {
      final result = await flushOutbox(ref.read(servicesProvider), userId);
      if ((result.sent > 0 || result.failed > 0) && mounted) {
        ref
          ..invalidate(workspaceAuditsProvider)
          ..invalidate(allAuditsProvider)
          ..invalidate(adviceProvider)
          ..invalidate(openTasksProvider)
          ..invalidate(auditProvider)
          ..invalidate(planForAuditProvider);
        if (result.sent > 0) ref.read(feedbackProvider).success();
      }
    } finally {
      _running = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref
      ..listen(onlineProvider, (previous, online) {
        if (online && previous != true) _sync();
      })
      ..listen(authProvider.select((s) => s.user?.id), (_, id) {
        if (id != null) _sync();
      });
    return widget.child;
  }
}
