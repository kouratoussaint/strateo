import 'dart:async';

import 'package:strateo_app/app/services.dart';
import 'package:strateo_app/app/theme_store.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/data/profiles.dart';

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
}

class Fakes {
  Fakes() : auth = FakeAuth(), themeStore = MemoryThemeStore() {
    profiles = FakeProfiles(auth);
  }

  final FakeAuth auth;
  late final FakeProfiles profiles;
  final MemoryThemeStore themeStore;

  AppServices get services => AppServices(auth: auth, profiles: profiles, themeStore: themeStore);
}
