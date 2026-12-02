import 'dart:async';

import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/data/audits.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/data/workspace_detail.dart';
import 'package:strateo_app/data/workspaces.dart';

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

  bool _mine(Object? workspaceId) =>
      store.rows.any((w) => w.summary.id == workspaceId && w.ownerId == auth.currentUser?.id);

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
      'completed_at': '2026-12-02T10:00:00Z',
      'audit_scores': p['score'],
      'dimension_results': p['dimensions'],
      'criterion_results': p['criteria'],
      'recommendations': [
        for (final (i, r) in (p['recommendations']! as List).cast<Map<String, Object?>>().indexed) {...r, 'id': 'r$i'},
      ],
      'audit_evidence': [
        for (final e in (p['evidence']! as List).cast<Map<String, Object?>>())
          {...e, 'audit_sources': sources[e['source_id']]},
      ],
    };
  }

  @override
  Future<List<AuditSummary>> listForWorkspace(String workspaceId) async => [
    for (final p in saved.values.toList().reversed)
      if (p['workspace_id'] == workspaceId && _mine(workspaceId)) auditSummaryFromRow(_row(p)),
  ];

  @override
  Future<AuditDetail> get(String auditId) async {
    final p = saved[auditId];
    if (p == null || !_mine(p['workspace_id'])) throw const DataError(DataErrorKind.notFound);
    return auditDetailFromRow(_row(p));
  }
}

class Fakes {
  Fakes() : auth = FakeAuth(), themeStore = MemoryThemeStore() {
    profiles = FakeProfiles(auth);
    workspaces = FakeWorkspaces(auth);
    workspaceDetail = FakeWorkspaceDetail(auth, workspaces);
    audits = FakeAudits(auth, workspaces);
  }

  final FakeAuth auth;
  late final FakeProfiles profiles;
  late final FakeWorkspaces workspaces;
  late final FakeWorkspaceDetail workspaceDetail;
  late final FakeAudits audits;
  final MemoryThemeStore themeStore;

  AppServices get services => AppServices(
    auth: auth,
    profiles: profiles,
    workspaces: workspaces,
    workspaceDetail: workspaceDetail,
    audits: audits,
    themeStore: themeStore,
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
