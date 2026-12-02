import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_types.dart';
import '../audit/framework.dart';
import '../brand/logo.dart';
import '../data/audit_lists.dart';
import '../data/audits.dart';
import '../data/brand.dart';
import '../data/notifications.dart';
import '../data/profiles.dart' show DataError;
import '../data/plans.dart';
import '../data/workspace_detail.dart';

import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../data/workspaces.dart';
import 'services.dart';

/// État de session partagé par le routeur et les écrans.
class AuthState {
  const AuthState({this.user, this.passwordRecovery = false, this.linkError});

  final AuthUser? user;

  /// Arrivée par un lien de réinitialisation : l'écran du nouveau mot de passe doit s'afficher.
  final bool passwordRecovery;

  /// Dernier lien reçu par e-mail inutilisable (expiré, déjà utilisé, autre appareil).
  final AuthErrorKind? linkError;

  bool get signedIn => user != null;

  @override
  bool operator ==(Object other) =>
      other is AuthState &&
      other.user == user &&
      other.passwordRecovery == passwordRecovery &&
      other.linkError == linkError;

  @override
  int get hashCode => Object.hash(user, passwordRecovery, linkError);
}

/// Source unique de l'état de session : session restaurée au démarrage puis suivie en continu.
class AuthController extends Notifier<AuthState> {
  @override
  AuthState build() {
    final services = ref.watch(servicesProvider);
    final gateway = services.auth;
    // Les données copiées sur l'appareil ne survivent jamais à la session (ADR-0031).
    void forgetCopies() => unawaited(services.readCache.clear().catchError((Object _) {}));
    final sub = gateway.events.listen((event) {
      if (event.user == null) forgetCopies();
      state = AuthState(
        user: event.user,
        passwordRecovery: event.passwordRecovery || (state.passwordRecovery && event.user != null),
        linkError: event.linkError,
      );
    });
    ref.onDispose(sub.cancel);
    final user = gateway.currentUser;
    if (user == null) forgetCopies();
    return AuthState(user: user);
  }

  /// Le nouveau mot de passe est enregistré : fin du parcours de réinitialisation.
  void recoveryDone() => state = AuthState(user: state.user);

  /// Le message sur le lien a été lu.
  void clearLinkError() => state = AuthState(user: state.user, passwordRecovery: state.passwordRecovery);
}

final authProvider = NotifierProvider<AuthController, AuthState>(AuthController.new);

/// Profil de l'utilisateur connecté (rechargé à chaque changement d'utilisateur, vidé à la déconnexion).
final profileProvider = FutureProvider((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return null;
  return ref.watch(servicesProvider).profiles.get(userId);
});

/// Espaces de l'utilisateur connecté (vidés à la déconnexion).
final workspacesProvider = FutureProvider((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return const <WorkspaceSummary>[];
  return ref.watch(servicesProvider).workspaces.listMine();
});

/// Référentiel des secteurs (lecture seule).
final sectorsProvider = FutureProvider((ref) => ref.watch(servicesProvider).workspaces.sectors());

/// Fiche d'un espace (rechargée après chaque modification).
final workspaceDetailProvider = FutureProvider.family<WorkspaceDetail, String>((ref, workspaceId) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) throw StateError('Aucun utilisateur connecté');
  return ref.watch(servicesProvider).workspaceDetail.get(workspaceId, userId);
});

/// Audits d'un espace (les plus récents d'abord).
final workspaceAuditsProvider = FutureProvider.family<List<AuditSummary>, String>(
  (ref, workspaceId) => ref.watch(servicesProvider).audits.listForWorkspace(workspaceId),
);

/// Audits de tous les espaces (écran Audits et base de l'écran Conseils, ADR-0041).
final allAuditsProvider = FutureProvider<List<AuditListItem>>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) throw StateError('Aucun utilisateur connecté');
  return ref.watch(servicesProvider).audits.listAll();
});

/// Conseils : recommandations du dernier audit terminé de chaque espace actif (ADR-0041).
typedef Advice = ({List<AuditListItem> audits, List<AdviceItem> items});

final adviceProvider = FutureProvider<Advice>((ref) async {
  final latest = latestAuditPerWorkspace(await ref.watch(allAuditsProvider.future));
  if (latest.isEmpty) return (audits: latest, items: const <AdviceItem>[]);
  final items = await ref.watch(servicesProvider).audits.listRecommendations([for (final a in latest) a.summary.id]);
  return (audits: latest, items: items);
});

/// Tâches ouvertes des espaces actifs, échéance la plus proche d'abord (accueil, ADR-0042).
final openTasksProvider = FutureProvider<List<OpenTask>>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) throw StateError('Aucun utilisateur connecté');
  return ref.watch(servicesProvider).plans.openTasks();
});

/// Audit enregistré.
final auditProvider = FutureProvider.family<AuditDetail, String>(
  (ref, auditId) => ref.watch(servicesProvider).audits.get(auditId),
);

/// Référentiel embarqué (copie de frameworks/reference.json).
final frameworkProvider = FutureProvider<sc.Framework>((ref) => loadFramework());

/// Kit de marque d'un espace (null s'il n'a jamais été renseigné, ADR-0033).
final brandKitProvider = FutureProvider.family<BrandKit?, String>(
  (ref, workspaceId) => ref.watch(servicesProvider).brand.kit(workspaceId),
);

/// Logo du préparateur des rapports (compte connecté), ou null.
final myLogoProvider = FutureProvider<Logo?>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return null;
  return ref.watch(servicesProvider).brand.myLogo(userId);
});

/// Versions publiées des applications (invitation à mettre à jour, ADR-0038) ; vides en cas d'erreur.
final publishedVersionsProvider = FutureProvider<Map<String, String>>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return const {};
  try {
    return await ref.watch(servicesProvider).settings.publishedVersions();
  } on Object {
    return const {};
  }
});

/// Nombre de notifications non lues (pastille de l'en-tête) ; rappels des tâches créés au passage (ADR-0037).
final unreadNotificationsProvider = FutureProvider<int>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return 0;
  return ref.watch(servicesProvider).notifications.refresh();
});

/// Notifications de la personne connectée, plus récentes d'abord ; rappels à jour avant la liste.
final notificationsProvider = FutureProvider<List<AppNotification>>((ref) async {
  final userId = ref.watch(authProvider.select((s) => s.user?.id));
  if (userId == null) return const [];
  final repo = ref.watch(servicesProvider).notifications;
  try {
    await repo.refresh();
  } on DataError {
    // rappels non créés (réseau, serveur) : la liste connue reste affichée
  }
  return repo.list();
});

/// Plan d'action créé à partir d'un audit (null s'il n'existe pas encore).
final planForAuditProvider = FutureProvider.family<ActionPlan?, String>(
  (ref, auditId) => ref.watch(servicesProvider).plans.forAudit(auditId),
);
