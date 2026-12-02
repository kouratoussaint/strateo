import 'dart:async';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'auth_types.dart';

/// Adresse de retour des liens envoyés par e-mail (filtre d'intention dans AndroidManifest.xml).
const authRedirectUri = 'com.strateo.app://login-callback';

/// Traduit une erreur Supabase Auth en catégorie stable (jamais affichée telle quelle).
AuthErrorKind classifyAuthError(Object error) {
  if (error is sb.AuthRetryableFetchException) return AuthErrorKind.network;
  if (error is sb.AuthWeakPasswordException) return AuthErrorKind.weakPassword;
  if (error is sb.AuthPKCEGrantCodeExchangeError) return AuthErrorKind.linkOtherDevice;
  if (error is SocketException || error is TimeoutException) return AuthErrorKind.network;
  if (error is! sb.AuthException) return AuthErrorKind.unknown;
  return switch (error.code) {
    'invalid_credentials' => AuthErrorKind.invalidCredentials,
    'email_not_confirmed' => AuthErrorKind.emailNotConfirmed,
    'weak_password' => AuthErrorKind.weakPassword,
    'same_password' => AuthErrorKind.samePassword,
    'email_address_invalid' || 'validation_failed' => AuthErrorKind.invalidEmail,
    'email_address_not_authorized' => AuthErrorKind.emailNotAuthorized,
    'over_request_rate_limit' || 'over_email_send_rate_limit' => AuthErrorKind.rateLimited,
    'otp_expired' || 'flow_state_expired' || 'flow_state_not_found' || 'bad_code_verifier' => AuthErrorKind.linkInvalid,
    'reauthentication_needed' ||
    'reauthentication_not_valid' ||
    'session_not_found' ||
    'session_expired' => AuthErrorKind.reauthentication,
    'signup_disabled' || 'email_provider_disabled' => AuthErrorKind.signupDisabled,
    _ => AuthErrorKind.unknown,
  };
}

AuthUser? _toUser(sb.User? user) => user == null ? null : AuthUser(id: user.id, email: user.email);

/// Session conservée dans le stockage chiffré d'Android (Keystore), jamais en clair.
class SecureSessionStorage extends sb.LocalStorage {
  const SecureSessionStorage([this._storage = const FlutterSecureStorage()]);

  final FlutterSecureStorage _storage;
  static const _key = 'strateo.session';

  @override
  Future<void> initialize() async {}

  @override
  Future<bool> hasAccessToken() => _storage.containsKey(key: _key);

  @override
  Future<String?> accessToken() => _storage.read(key: _key);

  @override
  Future<void> removePersistedSession() => _storage.delete(key: _key);

  @override
  Future<void> persistSession(String persistSessionString) => _storage.write(key: _key, value: persistSessionString);
}

/// Vérificateur PKCE (éphémère) également conservé dans le stockage chiffré.
class SecurePkceStorage extends sb.GotrueAsyncStorage {
  const SecurePkceStorage([this._storage = const FlutterSecureStorage()]);

  final FlutterSecureStorage _storage;

  @override
  Future<String?> getItem({required String key}) => _storage.read(key: 'strateo.pkce.$key');

  @override
  Future<void> removeItem({required String key}) => _storage.delete(key: 'strateo.pkce.$key');

  @override
  Future<void> setItem({required String key, required String value}) =>
      _storage.write(key: 'strateo.pkce.$key', value: value);
}

/// Implémentation Supabase : flux PKCE, liens reçus par e-mail traités par supabase_flutter.
class SupabaseAuthGateway implements AuthGateway {
  SupabaseAuthGateway(this._auth);

  final sb.GoTrueClient _auth;

  Future<AuthOutcome> _guard(Future<void> Function() action, {Set<String> neutralCodes = const {}}) async {
    try {
      await action();
      return const AuthOutcome.success();
    } on sb.AuthException catch (e) {
      // Réponse identique, que l'adresse ait un compte ou non (pas d'énumération).
      if (e.code != null && neutralCodes.contains(e.code)) return const AuthOutcome.success();
      return AuthOutcome.failure(classifyAuthError(e));
    } on Object catch (e) {
      return AuthOutcome.failure(classifyAuthError(e));
    }
  }

  @override
  AuthUser? get currentUser => _toUser(_auth.currentUser);

  @override
  Stream<AuthEvent> get events => _auth.onAuthStateChange.transform(
    StreamTransformer.fromHandlers(
      handleData: (state, sink) => sink.add(
        AuthEvent(
          user: _toUser(state.session?.user),
          passwordRecovery: state.event == sb.AuthChangeEvent.passwordRecovery,
        ),
      ),
      // Lien expiré ou ouvert ailleurs : signalé sans fermer la session en cours.
      handleError: (Object error, _, sink) =>
          sink.add(AuthEvent(user: currentUser, linkError: classifyAuthError(error))),
    ),
  );

  @override
  Future<AuthOutcome> signIn(String email, String password) =>
      _guard(() => _auth.signInWithPassword(email: email.trim(), password: password));

  @override
  Future<AuthOutcome> signUp({required String email, required String password, required String displayName}) => _guard(
    () => _auth.signUp(
      email: email.trim(),
      password: password,
      emailRedirectTo: authRedirectUri,
      data: {'display_name': displayName.trim()},
    ),
    neutralCodes: {'user_already_exists', 'email_exists'},
  );

  @override
  Future<AuthOutcome> resendConfirmation(String email) =>
      _guard(() => _auth.resend(type: sb.OtpType.signup, email: email.trim(), emailRedirectTo: authRedirectUri));

  @override
  Future<AuthOutcome> requestPasswordReset(String email) => _guard(
    () => _auth.resetPasswordForEmail(email.trim(), redirectTo: authRedirectUri),
    neutralCodes: {'user_not_found'},
  );

  @override
  Future<AuthOutcome> updatePassword(String password) =>
      _guard(() => _auth.updateUser(sb.UserAttributes(password: password)));

  @override
  Future<void> signOut() async {
    // Déconnexion locale même sans réseau : la session ne doit pas survivre sur l'appareil.
    try {
      await _auth.signOut(scope: sb.SignOutScope.local);
    } on Object {
      await _auth.signOut(scope: sb.SignOutScope.local).catchError((_) {});
    }
  }
}
