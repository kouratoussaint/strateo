import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:strateo_app/app/feedback.dart';
import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/data/account.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/plans.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/workspace_detail.dart';
import 'package:strateo_app/data/workspaces.dart';
import 'package:strateo_app/data/social_search.dart';
import 'package:strateo_app/imports/file_source.dart';
import 'package:strateo_app/imports/page_image.dart';
import 'package:strateo_app/imports/pdf.dart';
import 'package:strateo_app/offline/connectivity.dart';
import 'package:strateo_app/offline/outbox.dart';
import 'package:strateo_app/offline/read_cache.dart';
import 'package:strateo_app/brand/logo.dart';
import 'package:strateo_app/tools/decode_image.dart';
import 'package:strateo_app/data/brand.dart';
import 'package:strateo_app/data/notifications.dart';
import 'package:strateo_app/data/versions.dart';
import 'package:strateo_app/report/share.dart';
import 'package:strateo_app/imports/ocr.dart';

class FakeAccount {
  FakeAccount(this.id, this.email, this.password, {required this.confirmed, required this.displayName});

  final String id;
  final String email;
  String password;
  bool confirmed;
  final String displayName;
}

/// Double en mémoire de l'authentification (miroir de apps/web/src/test/fakes.ts).
class FakeAuth implements AuthGateway {
  final accounts = <String, FakeAccount>{};
  final calls = <(String, List<Object?>)>[];
  final failNext = <String, AuthErrorKind>{};
  final _events = StreamController<AuthEvent>.broadcast(sync: true);
  AuthUser? _user;
  var _seq = 0;

  FakeAccount addAccount(String email, String password, {bool confirmed = true, String displayName = ''}) {
    final account = FakeAccount('u${++_seq}', email, password, confirmed: confirmed, displayName: displayName);
    accounts[email] = account;
    return account;
  }

  /// Session ouverte avant le démarrage de l'application (session restaurée).
  void restore(FakeAccount account) => _user = AuthUser(id: account.id, email: account.email);

  /// Compte supprimé côté serveur (delete_my_account) : il ne peut plus se connecter.
  void removeAccount(String id) => accounts.removeWhere((_, a) => a.id == id);

  /// Événement venu de l'extérieur : lien reçu par e-mail, expiration, autre appareil.
  void emit(AuthEvent event) {
    _user = event.user;
    _events.add(event);
  }

  void _set(AuthUser? user) => emit(AuthEvent(user: user));

  List<List<Object?>> callsOf(String method) => [
    for (final c in calls)
      if (c.$1 == method) c.$2,
  ];

  AuthOutcome? _failure(String method) {
    final error = failNext.remove(method);
    return error == null ? null : AuthOutcome.failure(error);
  }

  @override
  AuthUser? get currentUser => _user;

  @override
  Stream<AuthEvent> get events => _events.stream;

  @override
  Future<AuthOutcome> signIn(String email, String password) async {
    calls.add(('signIn', [email]));
    final failed = _failure('signIn');
    if (failed != null) return failed;
    final account = accounts[email.trim()];
    if (account == null || account.password != password) {
      return const AuthOutcome.failure(AuthErrorKind.invalidCredentials);
    }
    if (!account.confirmed) return const AuthOutcome.failure(AuthErrorKind.emailNotConfirmed);
    _set(AuthUser(id: account.id, email: account.email));
    return const AuthOutcome.success();
  }

  @override
  Future<AuthOutcome> signUp({required String email, required String password, required String displayName}) async {
    calls.add(('signUp', [email, displayName]));
    final failed = _failure('signUp');
    if (failed != null) return failed;
    accounts.putIfAbsent(
      email.trim(),
      () => FakeAccount('u${++_seq}', email.trim(), password, confirmed: false, displayName: displayName.trim()),
    );
    return const AuthOutcome.success();
  }

  @override
  Future<AuthOutcome> resendConfirmation(String email) async {
    calls.add(('resendConfirmation', [email]));
    return _failure('resendConfirmation') ?? const AuthOutcome.success();
  }

  @override
  Future<AuthOutcome> requestPasswordReset(String email) async {
    calls.add(('requestPasswordReset', [email]));
    return _failure('requestPasswordReset') ?? const AuthOutcome.success();
  }

  @override
  Future<AuthOutcome> updatePassword(String password) async {
    calls.add(('updatePassword', const []));
    final failed = _failure('updatePassword');
    if (failed != null) return failed;
    final account = accounts.values.where((a) => a.id == _user?.id).firstOrNull;
    if (account == null) return const AuthOutcome.failure(AuthErrorKind.reauthentication);
    if (account.password == password) return const AuthOutcome.failure(AuthErrorKind.samePassword);
    account.password = password;
    return const AuthOutcome.success();
  }

  @override
  Future<void> signOut() async {
    calls.add(('signOut', const []));
    _set(null);
  }
}

/// Double des profils : un utilisateur ne lit que le sien (comme la RLS).
class FakeProfiles implements ProfileRepository {
  FakeProfiles(this.auth);

  final FakeAuth auth;
  final rows = <String, Profile>{};
  DataErrorKind? failNext;

  void _guard(String userId) {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
    if (auth.currentUser?.id != userId) throw const DataError(DataErrorKind.forbidden);
  }

  Profile _row(String userId) => rows.putIfAbsent(userId, () {
    final account = auth.accounts.values.where((a) => a.id == userId).firstOrNull;
    final name = account?.displayName ?? '';
    return Profile(id: userId, displayName: name.isEmpty ? null : name);
  });

  @override
  Future<Profile> get(String userId) async {
    _guard(userId);
    return _row(userId);
  }

  @override
  Future<Profile> updateDisplayName(String userId, String displayName) async {
    _guard(userId);
    final updated = Profile(id: userId, displayName: displayName.trim(), accountMode: _row(userId).accountMode);
    rows[userId] = updated;
    return updated;
  }

  @override
  Future<Profile> setAccountMode(String userId, AccountMode mode) async {
    _guard(userId);
    final updated = Profile(id: userId, displayName: _row(userId).displayName, accountMode: mode);
    rows[userId] = updated;
    return updated;
  }
}

const fakeSectors = [
  Sector('general', 'Autre / Général'),
  Sector('restaurant', 'Restauration'),
  Sector('mode', 'Mode et habillement'),
];

class FakeWorkspaceRow {
  FakeWorkspaceRow(this.ownerId, this.summary, {this.timezone = 'Africa/Ouagadougou'});

  final String ownerId;
  WorkspaceSummary summary;
  String timezone;
  BusinessProfile? details;
  final objectives = <Objective>[];
  final socials = <SocialAccount>[];

  void update({String? name, WorkspaceType? type, bool? archived, String? sectorId, String? country, String? city}) {
    summary = WorkspaceSummary(
      id: summary.id,
      name: name ?? summary.name,
      type: type ?? summary.type,
      archived: archived ?? summary.archived,
      sectorId: sectorId ?? summary.sectorId,
      country: country ?? summary.country,
      city: city ?? summary.city,
    );
  }
}

/// Double des espaces : chaque espace n'est visible que par son propriétaire (comme la RLS).
class FakeWorkspaces implements WorkspaceRepository {
  FakeWorkspaces(this.auth);

  final FakeAuth auth;
  final rows = <FakeWorkspaceRow>[];
  final setupCalls = <SetupWorkspaceInput>[];
  DataErrorKind? failNext;
  int sectorFailures = 0;

  void _take() {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
  }

  @override
  Future<List<WorkspaceSummary>> listMine() async {
    _take();
    return [
      for (final r in rows)
        if (r.ownerId == auth.currentUser?.id) r.summary,
    ];
  }

  @override
  Future<String> setup(SetupWorkspaceInput input) async {
    setupCalls.add(input);
    _take();
    final me = auth.currentUser?.id;
    if (me == null) throw const DataError(DataErrorKind.forbidden);
    final existing = rows.where((r) => r.summary.id == input.id).firstOrNull;
    if (existing != null) {
      if (existing.ownerId != me) throw const DataError(DataErrorKind.forbidden);
      return input.id;
    }
    rows.add(
      FakeWorkspaceRow(
        me,
        WorkspaceSummary(
          id: input.id,
          name: input.name.trim(),
          type: input.type,
          sectorId: input.sectorId,
          country: input.country,
          city: input.city,
        ),
        timezone: input.timezone,
      ),
    );
    return input.id;
  }

  @override
  Future<List<Sector>> sectors() async {
    if (sectorFailures > 0) {
      sectorFailures--;
      throw const DataError(DataErrorKind.network);
    }
    return fakeSectors;
  }
}

/// Double de la fiche d'espace : mêmes règles que la RLS (membre pour lire, gestion sur espace actif).
class FakeWorkspaceDetail implements WorkspaceDetailRepository {
  FakeWorkspaceDetail(this.auth, this.store);

  final FakeAuth auth;
  final FakeWorkspaces store;
  DataErrorKind? failNext;
  var _seq = 0;

  FakeWorkspaceRow _visible(String id) {
    final row = store.rows.where((r) => r.summary.id == id && r.ownerId == auth.currentUser?.id).firstOrNull;
    if (row == null) throw const DataError(DataErrorKind.notFound);
    return row;
  }

  FakeWorkspaceRow _manageable(String id) {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
    final row = _visible(id);
    if (row.summary.archived) throw const DataError(DataErrorKind.forbidden);
    return row;
  }

  @override
  Future<WorkspaceDetail> get(String workspaceId, String userId) async {
    final r = _visible(workspaceId);
    final s = r.summary;
    final d = r.details;
    return WorkspaceDetail(
      id: s.id,
      name: s.name,
      type: s.type,
      archived: s.archived,
      role: MemberRole.owner,
      profile: BusinessProfile(
        sectorId: s.sectorId ?? 'general',
        country: s.country ?? 'BF',
        city: s.city,
        timezone: r.timezone,
        description: d?.description,
        audience: d?.audience,
        contactEmail: d?.contactEmail,
        contactPhone: d?.contactPhone,
        website: d?.website,
      ),
      objectives: List.of(r.objectives),
      socialAccounts: List.of(r.socials),
    );
  }

  @override
  Future<void> rename(String workspaceId, String name) async => _manageable(workspaceId).update(name: name.trim());

  @override
  Future<void> updateProfile(String workspaceId, BusinessProfile p) async {
    final r = _manageable(workspaceId)..update(sectorId: p.sectorId, country: p.country, city: p.city);
    r.timezone = p.timezone;
    r.details = p;
  }

  @override
  Future<void> addObjective(
    String workspaceId, {
    required String objective,
    String? metric,
    double? target,
    String? deadline,
  }) async {
    _manageable(workspaceId).objectives.add(
      Objective(id: 'o${++_seq}', objective: objective.trim(), metric: metric, target: target, deadline: deadline),
    );
  }

  @override
  Future<void> setObjectiveStatus(String workspaceId, String objectiveId, ObjectiveStatus status) async {
    final r = _manageable(workspaceId);
    final i = r.objectives.indexWhere((o) => o.id == objectiveId);
    final o = r.objectives[i];
    r.objectives[i] = Objective(
      id: o.id,
      objective: o.objective,
      metric: o.metric,
      target: o.target,
      deadline: o.deadline,
      status: status,
    );
  }

  @override
  Future<void> deleteObjective(String workspaceId, String objectiveId) async =>
      _manageable(workspaceId).objectives.removeWhere((o) => o.id == objectiveId);

  @override
  Future<void> addSocialAccount(
    String workspaceId, {
    required Platform platform,
    required String profileUrl,
    String? handle,
  }) async {
    final r = _manageable(workspaceId);
    final url = checkProfileUrl(platform, profileUrl).url;
    if (url == null) throw const DataError(DataErrorKind.invalid);
    if (r.socials.any((s) => s.platform == platform && s.profileUrl == url)) {
      throw const DataError(DataErrorKind.duplicate);
    }
    final h = handle?.trim();
    r.socials.add(
      SocialAccount(id: 's${++_seq}', platform: platform, profileUrl: url, handle: h == null || h.isEmpty ? null : h),
    );
  }

  @override
  Future<void> deleteSocialAccount(String workspaceId, String accountId) async =>
      _manageable(workspaceId).socials.removeWhere((s) => s.id == accountId);

  @override
  Future<void> convertProspect(String workspaceId) async {
    final r = _visible(workspaceId);
    if (r.summary.type != WorkspaceType.prospect) throw const DataError(DataErrorKind.invalid);
    r.update(type: WorkspaceType.client);
  }

  @override
  Future<void> setArchived(String workspaceId, {required bool archived}) async =>
      _visible(workspaceId).update(archived: archived);
}

/// Double des audits : conserve la charge utile de save_core_audit et la relit comme la base (idempotent).
class FakeAudits implements AuditRepository {
  FakeAudits(this.auth, this.store);

  final FakeAuth auth;
  final FakeWorkspaces store;
  final saved = <String, Map<String, Object?>>{};
  final saveCalls = <Map<String, Object?>>[];
  DataErrorKind? failNext;

  /// Recommandations passées à « acceptée » (par la création d'un plan).
  final accepted = <String>{};

  /// Nombre de lectures en échec (réseau) des écrans Audits et Conseils.
  int failListAll = 0;
  int failAdvice = 0;
  final adviceCalls = <List<String>>[];
  final removeCalls = <String>[];
  DataErrorKind? failRemoveNext;

  /// Appelé après une suppression (les plans de l'audit disparaissent avec lui, comme delete_audit).
  void Function(String auditId) onRemove = (_) {};

  bool _mine(Object? workspaceId) =>
      store.rows.any((w) => w.summary.id == workspaceId && w.ownerId == auth.currentUser?.id);

  /// Audit terminé déposé directement (sans passer par le moteur) pour les tests de suivi.
  void seed(
    String id,
    String workspaceId,
    List<Map<String, Object?>> recommendations, [
    Map<String, Object?> extra = const {},
  ]) {
    saved[id] = {
      'id': id,
      'workspace_id': workspaceId,
      'type': 'profile',
      'platform': 'instagram',
      'period_start': '2026-11-01',
      'period_end': '2026-11-30',
      'final_status': 'completed',
      'framework_version': '1.0.0-draft',
      'score': {'status': 'insufficient', 'global_score': null, 'coverage': 20, 'engine_version': 'test'},
      'sources': <Map<String, Object?>>[],
      'evidence': <Map<String, Object?>>[],
      'criteria': <Map<String, Object?>>[],
      'dimensions': <Map<String, Object?>>[],
      'recommendations': recommendations,
      ...extra,
    };
  }

  @override
  Future<String> save(Map<String, Object?> payload) async {
    saveCalls.add(payload);
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
    if (!_mine(payload['workspace_id'])) throw const DataError(DataErrorKind.forbidden);
    final id = payload['id']! as String;
    saved.putIfAbsent(id, () => payload);
    return id;
  }

  /// Ligne relue comme PostgREST la renverrait (champs imbriqués).
  Map<String, Object?> _row(Map<String, Object?> p) {
    final sources = {for (final s in (p['sources']! as List).cast<Map<String, Object?>>()) s['id']: s};
    return {
      ...p,
      'status': p['final_status'],
      'completed_at': p['completed_at'] ?? '2026-12-02T10:00:00Z',
      'audit_scores': p['score'],
      'dimension_results': p['dimensions'],
      'criterion_results': p['criteria'],
      'recommendations': [
        for (final (i, r) in (p['recommendations']! as List).cast<Map<String, Object?>>().indexed)
          {...r, 'id': '${p['id']}-r$i', 'status': accepted.contains('${p['id']}-r$i') ? 'accepted' : 'open'},
      ],
      'audit_evidence': [
        for (final e in (p['evidence']! as List).cast<Map<String, Object?>>())
          {...e, 'audit_sources': sources[e['source_id']]},
      ],
    };
  }

  @override
  Future<bool> remove(String auditId) async {
    removeCalls.add(auditId);
    final kind = failRemoveNext;
    if (kind != null) {
      failRemoveNext = null;
      throw DataError(kind);
    }
    final p = saved[auditId];
    if (p == null || !_mine(p['workspace_id'])) return false;
    if (store.rows.any((w) => w.summary.id == p['workspace_id'] && w.summary.archived)) {
      throw const DataError(DataErrorKind.forbidden);
    }
    saved.remove(auditId);
    onRemove(auditId);
    return true;
  }

  @override
  Future<List<AuditSummary>> listForWorkspace(String workspaceId) async => [
    for (final p in saved.values.toList().reversed)
      if (p['workspace_id'] == workspaceId && _mine(workspaceId)) auditSummaryFromRow(_row(p)),
  ];

  @override
  Future<List<AuditListItem>> listAll() async {
    if (failListAll > 0) {
      failListAll--;
      throw const DataError(DataErrorKind.network);
    }
    return [
      for (final p in saved.values.toList().reversed)
        for (final w in store.rows)
          if (w.summary.id == p['workspace_id'] && w.ownerId == auth.currentUser?.id)
            AuditListItem(
              summary: auditSummaryFromRow(_row(p)),
              workspaceName: w.summary.name,
              workspaceArchived: w.summary.archived,
            ),
    ];
  }

  @override
  Future<List<AdviceItem>> listRecommendations(List<String> auditIds) async {
    adviceCalls.add(auditIds);
    if (failAdvice > 0) {
      failAdvice--;
      throw const DataError(DataErrorKind.network);
    }
    final out = <AdviceItem>[];
    for (final id in auditIds) {
      final p = saved[id];
      if (p == null || !_mine(p['workspace_id'])) continue;
      final detail = auditDetailFromRow(_row(p));
      out.addAll([
        for (final r in detail.recommendations)
          AdviceItem(recommendation: r, auditId: id, workspaceId: detail.summary.workspaceId),
      ]);
    }
    return out..sort((a, b) => compareByPriority(a.recommendation, b.recommendation));
  }

  @override
  Future<AuditDetail> get(String auditId) async {
    final p = saved[auditId];
    if (p == null || !_mine(p['workspace_id'])) throw const DataError(DataErrorKind.notFound);
    return auditDetailFromRow(_row(p));
  }
}

/// Plans d'action en mémoire, avec les mêmes règles que create_action_plan (idempotence, droits, acceptation).
class FakePlans implements PlanRepository {
  FakePlans(this.auth, this.store, this.audits);

  final FakeAuth auth;
  final FakeWorkspaces store;
  final FakeAudits audits;
  final plans = <String, ActionPlan>{};
  final createCalls = <Map<String, Object?>>[];
  DataErrorKind? failNext;
  DataErrorKind? failStatusNext;

  bool _mine(Object? workspaceId) =>
      store.rows.any((w) => w.summary.id == workspaceId && w.ownerId == auth.currentUser?.id && !w.summary.archived);

  /// Nombre de lectures en échec (réseau) des tâches de l'accueil.
  int failOpenTasks = 0;

  @override
  Future<List<OpenTask>> openTasks() async {
    if (failOpenTasks > 0) {
      failOpenTasks--;
      throw const DataError(DataErrorKind.network);
    }
    final out = <OpenTask>[];
    for (final plan in plans.values) {
      final w = store.rows.where((r) => r.summary.id == plan.workspaceId && r.ownerId == auth.currentUser?.id);
      if (w.isEmpty || w.first.summary.archived) continue;
      for (final t in plan.tasks) {
        if (t.status != 'todo' && t.status != 'in_progress') continue;
        out.add(
          OpenTask(
            id: t.id,
            title: t.title,
            status: t.status,
            priorityLevel: t.priorityLevel,
            dueAt: t.dueAt,
            workspaceId: plan.workspaceId,
            workspaceName: w.first.summary.name,
            auditId: plan.auditId,
          ),
        );
      }
    }
    out.sort((a, b) => (a.dueAt ?? '9999').compareTo(b.dueAt ?? '9999'));
    return out.take(openTasksMax).toList();
  }

  @override
  Future<String> create(Map<String, Object?> plan) async {
    createCalls.add(plan);
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
    if (!_mine(plan['workspace_id'])) throw const DataError(DataErrorKind.forbidden);
    final tasks = (plan['tasks']! as List).cast<Map<String, Object?>>();
    if (tasks.isEmpty) throw const DataError(DataErrorKind.invalid);
    final id = plan['id']! as String;
    if (!plans.containsKey(id)) {
      plans[id] = actionPlanFromRow({
        ...plan,
        'action_tasks': [
          for (final t in tasks) {...t, 'status': 'todo'},
        ],
      });
      for (final t in tasks) {
        if (t['recommendation_id'] case final String r) audits.accepted.add(r);
      }
    }
    return id;
  }

  @override
  Future<ActionPlan?> forAudit(String auditId) async {
    for (final p in plans.values.toList().reversed) {
      if (p.auditId == auditId &&
          store.rows.any((w) => w.summary.id == p.workspaceId && w.ownerId == auth.currentUser?.id)) {
        return p;
      }
    }
    return null;
  }

  final statusCalls = <(String, String, int)>[];

  @override
  Future<int> setTaskStatus(String workspaceId, String taskId, String status, int expectedVersion) async {
    statusCalls.add((taskId, status, expectedVersion));
    final kind = failStatusNext;
    if (kind != null) {
      failStatusNext = null;
      throw DataError(kind);
    }
    if (!_mine(workspaceId)) throw const DataError(DataErrorKind.forbidden);
    for (final MapEntry(:key, value: p) in plans.entries) {
      final task = p.tasks.where((t) => t.id == taskId).firstOrNull;
      if (p.workspaceId != workspaceId || task == null) continue;
      // Comme la mise à jour conditionnée par la version : aucune ligne si la tâche a changé entre-temps.
      if (task.version != expectedVersion) throw const DataError(DataErrorKind.conflict);
      _replace(key, taskId, (t) => t.withStatus(status, version: t.version + 1));
      return task.version + 1;
    }
    throw const DataError(DataErrorKind.conflict);
  }

  /// Modification faite ailleurs (autre membre, autre appareil) : nouvelle version de la tâche.
  void changeElsewhere(String taskId, String status) {
    for (final MapEntry(:key, value: p) in plans.entries.toList()) {
      if (p.tasks.any((t) => t.id == taskId)) {
        _replace(key, taskId, (t) => t.withStatus(status, version: t.version + 1));
      }
    }
  }

  void _replace(String planId, String taskId, ActionTask Function(ActionTask) change) {
    final p = plans[planId]!;
    plans[planId] = ActionPlan(
      id: p.id,
      workspaceId: p.workspaceId,
      auditId: p.auditId,
      title: p.title,
      horizonDays: p.horizonDays,
      tasks: [for (final t in p.tasks) t.id == taskId ? change(t) : t],
    );
  }
}

/// Kit de marque et logos en mémoire, avec les règles de la base (gestionnaires de l'espace, titulaire du logo).
/// Versions publiées en mémoire (réglage public).
class FakeSettings implements SettingsRepository {
  Map<String, String> versions = {};

  @override
  Future<Map<String, String>> publishedVersions() async => versions;
}

/// Notifications en mémoire de la personne connectée ; les rappels eux-mêmes sont testés en pgTAP (ADR-0037).
class FakeNotifications implements NotificationRepository {
  FakeNotifications(this.auth);

  final FakeAuth auth;
  final rows = <({String userId, Map<String, Object?> row})>[];
  final synced = <List<String>>[];
  int refreshCalls = 0;
  DataErrorKind? failNext;

  /// Nombre de lectures de la liste à faire échouer (réseau), indépendamment des autres appels.
  int failList = 0;
  int _seq = 0;

  void _take() {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
  }

  Iterable<Map<String, Object?>> get _mine =>
      rows.where((r) => r.userId == auth.currentUser?.id && r.row['dismissed_at'] == null).map((r) => r.row);

  Map<String, Object?> add(
    String userId, {
    required String type,
    required String title,
    String? body,
    String? workspaceId,
    String? readAt,
  }) {
    _seq++;
    final row = <String, Object?>{
      'id': 'notif-$_seq',
      'type': type,
      'title': title,
      'body': body,
      'workspace_id': workspaceId,
      'read_at': readAt,
      'created_at': DateTime.utc(2026, 12, 2, 8, _seq).toIso8601String(),
      'dismissed_at': null,
    };
    rows.add((userId: userId, row: row));
    return row;
  }

  @override
  Future<int> refresh() async {
    _take();
    refreshCalls++;
    return _mine.where((r) => r['read_at'] == null).length;
  }

  @override
  Future<List<AppNotification>> list() async {
    _take();
    if (failList > 0) {
      failList--;
      throw const DataError(DataErrorKind.network);
    }
    final mine = _mine.toList()..sort((a, b) => (b['created_at']! as String).compareTo(a['created_at']! as String));
    return [for (final r in mine) notificationFromRow(r)];
  }

  @override
  Future<void> markRead(List<String> ids) async {
    _take();
    for (final r in _mine) {
      if (ids.contains(r['id']) && r['read_at'] == null) r['read_at'] = '2026-12-02T09:00:00.000Z';
    }
  }

  @override
  Future<void> dismiss(String id) async {
    _take();
    for (final r in _mine.toList()) {
      if (r['id'] == id) r['dismissed_at'] = '2026-12-02T09:00:00.000Z';
    }
  }

  @override
  Future<void> recordSyncedAudits(List<String> auditIds) async {
    _take();
    synced.add([...auditIds]);
  }
}

class FakeBrand implements BrandRepository {
  FakeBrand(this.auth, this.store);

  final FakeAuth auth;
  final FakeWorkspaces store;
  final kits = <String, BrandKit>{};
  final logos = <String, Logo>{};
  DataErrorKind? failNext;

  void _take() {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
  }

  bool _manageable(String workspaceId) =>
      store.rows.any((w) => w.summary.id == workspaceId && w.ownerId == auth.currentUser?.id && !w.summary.archived);

  @override
  Future<BrandKit?> kit(String workspaceId) async {
    _take();
    if (!store.rows.any((w) => w.summary.id == workspaceId && w.ownerId == auth.currentUser?.id)) return null;
    return kits[workspaceId];
  }

  @override
  Future<void> saveKit(
    String workspaceId, {
    String? brandName,
    required List<String> palette,
    required List<String> fonts,
    String? notes,
  }) async {
    _take();
    final invalid = validateBrandKit(brandName: brandName, palette: palette, fonts: fonts, notes: notes);
    if (invalid != null) throw invalid;
    if (!_manageable(workspaceId)) throw const DataError(DataErrorKind.forbidden);
    kits[workspaceId] = BrandKit(
      brandName: brandName,
      palette: palette,
      fonts: fonts,
      notes: notes,
      logo: kits[workspaceId]?.logo,
    );
  }

  @override
  Future<void> setKitLogo(String workspaceId, Logo? logo) async {
    _take();
    if (!_manageable(workspaceId)) throw const DataError(DataErrorKind.forbidden);
    kits[workspaceId] = (kits[workspaceId] ?? const BrandKit()).withLogo(logo);
  }

  @override
  Future<Logo?> myLogo(String userId) async {
    _take();
    return userId == auth.currentUser?.id ? logos[userId] : null;
  }

  @override
  Future<void> setMyLogo(String userId, Logo? logo) async {
    _take();
    if (userId != auth.currentUser?.id) throw const DataError(DataErrorKind.forbidden);
    if (logo == null) {
      logos.remove(userId);
    } else {
      logos[userId] = logo;
    }
  }
}

/// PNG 1 × 1 valide.
final tinyPng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
);

/// Partage du rapport enregistré en mémoire (pas de feuille de partage en test).
class FakeReportSharer implements ReportSharer {
  final shared = <(Uint8List, String)>[];
  bool failNext = false;

  @override
  Future<void> share(Uint8List bytes, String fileName) async {
    if (failNext) {
      failNext = false;
      throw StateError('partage annulé');
    }
    shared.add((bytes, fileName));
  }
}

/// Sélecteur de fichiers : renvoie le fichier préparé par le test (null = annulation).
class FakeFileSource implements FileSource {
  PickedFile? next;
  final requested = <List<String>>[];

  /// Fichiers enregistrés (nom, contenu, type) ; [cancelSave] simule l'annulation par l'utilisateur.
  final saved = <(String, Uint8List, String)>[];
  bool cancelSave = false;

  @override
  Future<PickedFile?> pick(List<String> extensions) async {
    requested.add(extensions);
    return next;
  }

  @override
  Future<bool> save(String fileName, Uint8List bytes, String mimeType) async {
    if (cancelSave) return false;
    saved.add((fileName, bytes, mimeType));
    return true;
  }
}

/// Suppressions (compte, espace) avec les mêmes règles que delete_my_account et delete_workspace.
class FakeAccountRepo implements AccountRepository {
  FakeAccountRepo(this.auth, this.profiles, this.store, this.audits);

  final FakeAuth auth;
  final FakeProfiles profiles;
  final FakeWorkspaces store;
  final FakeAudits audits;
  final deleteCalls = <String>[];
  DataErrorKind? failNext;

  void _fail() {
    final kind = failNext;
    if (kind != null) {
      failNext = null;
      throw DataError(kind);
    }
  }

  @override
  Future<void> deleteAccount(String confirmation) async {
    deleteCalls.add('account:$confirmation');
    _fail();
    final user = auth.currentUser;
    if (user == null) throw const DataError(DataErrorKind.forbidden);
    if (confirmation != 'SUPPRIMER') throw const DataError(DataErrorKind.invalid);
    for (final w in store.rows.where((r) => r.ownerId == user.id).toList()) {
      _drop(w.summary.id);
    }
    auth.removeAccount(user.id);
    profiles.rows.remove(user.id);
  }

  @override
  Future<void> deleteWorkspace(String workspaceId, String confirmName) async {
    deleteCalls.add('workspace:$workspaceId');
    _fail();
    final w = store.rows.where((r) => r.summary.id == workspaceId).firstOrNull;
    if (w == null || w.ownerId != auth.currentUser?.id) throw const DataError(DataErrorKind.forbidden);
    if (confirmName != w.summary.name) throw const DataError(DataErrorKind.invalid);
    _drop(workspaceId);
  }

  void _drop(String id) {
    store.rows.removeWhere((r) => r.summary.id == id);
    audits.saved.removeWhere((_, p) => p['workspace_id'] == id);
  }
}

/// Sons et vibrations enregistrés au lieu d'être joués.
class FakeFeedbackDevice implements FeedbackDevice {
  final played = <(Sound, double)>[];
  final vibrations = <bool>[];

  @override
  Future<void> play(Sound sound, double volume) async => played.add((sound, volume));

  @override
  Future<void> vibrate({bool twice = false}) async => vibrations.add(twice);
}

/// Réseau simulé : état modifiable par le test, changements diffusés comme le ferait l'appareil.
class FakeNetworkStatus implements NetworkStatus {
  bool online = true;
  final _changes = StreamController<bool>.broadcast();

  void set(bool value) {
    online = value;
    _changes.add(value);
  }

  @override
  Future<bool> isOnline() async => online;

  @override
  Stream<bool> get changes => _changes.stream;
}

/// Lecture de texte simulée (OCR, ADR-0044) : paragraphes fournis par le test.
class FakeOcr implements OcrEngine {
  /// Paragraphes renvoyés (ou fonction de la page) ; une erreur simule un échec.
  Object next = const <OcrBlock>[];
  final calls = <({int bytes, int page})>[];

  /// Rotation demandée et signature du fichier (« PNG », JPEG « ÿØ ») pour chaque appel.
  final rotations = <int>[];
  final kinds = <String>[];

  @override
  Future<List<OcrBlock>> recognize(Uint8List image, int page, {int rotation = 0}) async {
    calls.add((bytes: image.length, page: page));
    rotations.add(rotation);
    kinds.add(
      image.length > 3 && image[1] == 0x50 && image[2] == 0x4e
          ? 'png'
          : (image.isNotEmpty && image[0] == 0xff ? 'jpeg' : 'autre'),
    );
    final n = next is Object Function(int) ? (next as Object Function(int))(page) : next;
    if (n is Exception) throw n;
    return [...(n as List<OcrBlock>)];
  }
}

/// Recherche de profils simulée (ADR-0048) : résultats, lectures et erreurs fournis par le test, appels enregistrés.
class FakeSocialSearch implements SocialSearchRepository {
  Object results = const <SocialChannel>[];
  final reads = <String, SocialRead>{};
  Object? readError;
  final calls = <String>[];

  @override
  Future<List<SocialChannel>> search(Platform platform, String query) async {
    calls.add('search ${platform.label} $query');
    final r = results;
    if (r is Exception) throw r;
    return [...(r as List<SocialChannel>)];
  }

  @override
  Future<SocialRead> read(Platform platform, String id, String since, String until) async {
    calls.add('read ${platform.label} $id $since $until');
    final e = readError;
    if (e != null) throw e;
    return reads[id] ?? (throw const SocialSearchError(SocialSearchErrorKind.notFound));
  }

  @override
  late final FakeFacebook facebook = FakeFacebook(calls);
}

/// Facebook simulé (ADR-0056) : connexion en attente pendant [pendingPolls] interrogations, Pages gérées, Pages trouvées,
/// lectures et erreurs fournies par le test ; appels enregistrés dans le journal commun.
class FakeFacebook implements FacebookRepository {
  FakeFacebook(this.calls);

  final List<String> calls;
  static const connection = 'cccccccccccccccccccccccccccccccc';
  int pendingPolls = 0;
  List<FacebookPage> managed = const [];
  Object found = const <FacebookPage>[];
  final reads = <String, FacebookRead>{};
  Object? readError;
  Object? connectError;
  bool originSent = false;

  @override
  Future<FacebookLogin> connect(String? origin) async {
    calls.add('facebook connect ${origin ?? '-'}');
    originSent = origin != null;
    final e = connectError;
    if (e != null) throw e;
    return (url: 'https://www.facebook.com/v27.0/dialog/oauth?client_id=1', connection: connection);
  }

  @override
  Future<List<FacebookPage>> pages(String connection) async {
    calls.add('facebook pages ${connection.substring(0, 4)}');
    if (pendingPolls > 0) {
      pendingPolls--;
      throw const SocialSearchError(SocialSearchErrorKind.pending);
    }
    return [...managed];
  }

  @override
  Future<void> disconnect(String connection) async => calls.add('facebook disconnect');

  @override
  Future<List<FacebookPage>> search(String query) async {
    calls.add('facebook search $query');
    final r = found;
    if (r is Exception) throw r;
    return [...(r as List<FacebookPage>)];
  }

  @override
  Future<FacebookRead> read(String id, String since, String until, String? connection) async {
    calls.add('facebook read $id $since $until ${connection == null ? 'publique' : 'connectée'}');
    final e = readError;
    if (e != null) throw e;
    return reads[id] ?? (throw const SocialSearchError(SocialSearchErrorKind.notFound));
  }
}

class Fakes {
  Fakes() : auth = FakeAuth(), themeStore = MemoryThemeStore() {
    profiles = FakeProfiles(auth);
    workspaces = FakeWorkspaces(auth);
    workspaceDetail = FakeWorkspaceDetail(auth, workspaces);
    audits = FakeAudits(auth, workspaces);
    plans = FakePlans(auth, workspaces, audits);
    account = FakeAccountRepo(auth, profiles, workspaces, audits);
    audits.onRemove = (auditId) => plans.plans.removeWhere((_, p) => p.auditId == auditId);
  }

  final FakeAuth auth;
  late final FakeProfiles profiles;
  late final FakeWorkspaces workspaces;
  late final FakeWorkspaceDetail workspaceDetail;
  late final FakeAudits audits;
  late final FakePlans plans;
  late final FakeAccountRepo account;
  late final FakeBrand brand = FakeBrand(auth, workspaces);
  late final FakeNotifications notifications = FakeNotifications(auth);
  final settings = FakeSettings();

  /// Formats reçus par la préparation des logos (exécutée sans isolat en test).
  final logoFormats = <ImageFormat>[];
  final reportSharer = FakeReportSharer();

  /// Adresses ouvertes dans le navigateur (connexion Facebook).
  final opened = <String>[];
  final ocr = FakeOcr();
  final socialSearch = FakeSocialSearch();
  final fileSource = FakeFileSource();
  final feedback = FakeFeedbackDevice();
  final outbox = MemoryOutboxStore();
  final network = FakeNetworkStatus();
  late final readCache = MemoryReadCache(isOnline: network.isOnline);
  final MemoryThemeStore themeStore;

  AppServices get services => AppServices(
    auth: auth,
    profiles: profiles,
    workspaces: workspaces,
    workspaceDetail: workspaceDetail,
    audits: audits,
    plans: plans,
    account: account,
    brand: brand,
    notifications: notifications,
    settings: settings,
    themeStore: themeStore,
    decodeImage: (bytes) async => decodeImageBytes(bytes),
    readPdf: (bytes) async => readPdfText(bytes),
    scanPdf: (bytes) async => readPdfPageFiles(bytes),
    ocr: ocr,
    socialSearch: socialSearch,
    openUrl: (url) async {
      opened.add('$url');
      return true;
    },
    prepareLogoBytes: (bytes) async => prepareLogo(
      bytes,
      reduce: (b, format) {
        logoFormats.add(format);
        return reduceToPng(b, format);
      },
    ),
    reportSharer: reportSharer,
    fileSource: fileSource,
    feedbackDevice: feedback,
    outbox: outbox,
    network: network,
    readCache: readCache,
  );

  /// Compte dont l'accueil est terminé : mode choisi et premier espace créé.
  void onboard(
    FakeAccount account, {
    AccountMode mode = AccountMode.business,
    String name = 'Boutique Awa',
    WorkspaceType? type,
  }) {
    profiles.rows[account.id] = Profile(
      id: account.id,
      displayName: account.displayName.isEmpty ? null : account.displayName,
      accountMode: mode,
    );
    final clients = mode == AccountMode.smm || mode == AccountMode.agency;
    workspaces.rows.add(
      FakeWorkspaceRow(
        account.id,
        WorkspaceSummary(
          id: 'ws-${account.id}',
          name: name,
          type:
              type ??
              (clients
                  ? WorkspaceType.client
                  : (mode == AccountMode.creator ? WorkspaceType.creator : WorkspaceType.business)),
          sectorId: 'mode',
          country: 'BF',
          city: 'Ouagadougou',
        ),
      ),
    );
  }
}
