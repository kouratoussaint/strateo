import 'dart:async';

import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/data/profiles.dart';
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
  FakeWorkspaceRow(this.ownerId, this.summary);

  final String ownerId;
  final WorkspaceSummary summary;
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

class Fakes {
  Fakes() : auth = FakeAuth(), themeStore = MemoryThemeStore() {
    profiles = FakeProfiles(auth);
    workspaces = FakeWorkspaces(auth);
  }

  final FakeAuth auth;
  late final FakeProfiles profiles;
  late final FakeWorkspaces workspaces;
  final MemoryThemeStore themeStore;

  AppServices get services =>
      AppServices(auth: auth, profiles: profiles, workspaces: workspaces, themeStore: themeStore);

  /// Compte dont l'accueil est terminé : mode choisi et premier espace créé.
  void onboard(FakeAccount account, {AccountMode mode = AccountMode.business, String name = 'Boutique Awa'}) {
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
          type: clients
              ? WorkspaceType.client
              : (mode == AccountMode.creator ? WorkspaceType.creator : WorkspaceType.business),
          sectorId: 'mode',
          country: 'BF',
          city: 'Ouagadougou',
        ),
      ),
    );
  }
}
