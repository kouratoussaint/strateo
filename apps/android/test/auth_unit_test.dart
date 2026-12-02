import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/app/auth_controller.dart';
import 'package:strateo_app/app/router.dart';
import 'package:strateo_app/auth/auth_types.dart';
import 'package:strateo_app/auth/messages.dart';
import 'package:strateo_app/auth/password.dart';
import 'package:strateo_app/auth/supabase_auth_gateway.dart';
import 'package:strateo_app/config/supabase_config.dart';
import 'package:strateo_app/data/profiles.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

String jwt(Map<String, Object> payload) =>
    'eyJhbGciOiJIUzI1NiJ9.${base64Url.encode(utf8.encode(jsonEncode(payload))).replaceAll('=', '')}.signature';

const key = 'sb_publishable_2fMsjHPdyYV5OaWnWWxJIA_W5ts-2p4';

ConfigProblem? problem(String? url, String? k) => switch (checkSupabaseConfig(url, k)) {
  ConfigOk() => null,
  ConfigError(:final problem) => problem,
};

void main() {
  group('configuration publique (parité avec le Web)', () {
    test('accepte l’URL HTTPS du projet et la clé publishable', () {
      final check = checkSupabaseConfig('https://abc.supabase.co/', key);
      expect(check, isA<ConfigOk>());
      expect((check as ConfigOk).config.url, 'https://abc.supabase.co');
    });

    test('accepte la pile locale (dont l’émulateur Android)', () {
      expect(problem('http://127.0.0.1:54321', key), isNull);
      expect(problem('http://10.0.2.2:54321', key), isNull);
    });

    test('refuse les configurations invalides', () {
      expect(problem(null, key), ConfigProblem.missing);
      expect(problem('', key), ConfigProblem.missing);
      expect(problem('https://abc.supabase.co', ' '), ConfigProblem.missing);
      for (final url in [
        'http://abc.supabase.co',
        'https://abc.supabase.co/rest/v1',
        'https://user:pass@abc.supabase.co',
        'https://abc.supabase.co?x=1',
        'pas une adresse',
        'ftp://abc.supabase.co',
      ]) {
        expect(problem(url, key), ConfigProblem.invalidUrl, reason: url);
      }
    });

    test('refuse toute clé secrète', () {
      expect(problem('https://abc.supabase.co', 'sb_secret_abcdefghijklmnop'), ConfigProblem.secretKey);
      expect(problem('https://abc.supabase.co', jwt({'role': 'service_role'})), ConfigProblem.secretKey);
    });

    test('ancienne clé anon acceptée, clé illisible refusée', () {
      expect(problem('https://abc.supabase.co', jwt({'role': 'anon'})), isNull);
      expect(problem('https://abc.supabase.co', jwt({'role': 'authenticated'})), ConfigProblem.invalidKey);
      expect(problem('https://abc.supabase.co', 'cle-quelconque'), ConfigProblem.invalidKey);
      expect(problem('https://abc.supabase.co', 'sb_publishable_'), ConfigProblem.invalidKey);
    });
  });

  group('politique de mot de passe (identique au serveur et au Web)', () {
    final cases = {
      'Abcdefghi1': true,
      'abcdefghi1': false,
      'ABCDEFGHI1': false,
      'Abcdefghij': false,
      'Abcdefgh1': false,
      'Éléphant-12': false,
      'Éléphant-B12': true,
      'A1${'b' * 70}': true,
      'A1${'b' * 71}': false,
      'Ab1${'é' * 35}': false,
    };
    cases.forEach((password, ok) => test('$password → $ok', () => expect(isPasswordAcceptable(password), ok)));

    test('adresse e-mail plausible', () {
      expect(isPlausibleEmail(' nom@domaine.bf '), isTrue);
      for (final bad in ['', 'nom', 'nom@', '@domaine.bf', 'nom@domaine', 'n om@domaine.bf', '${'a' * 250}@d.bf']) {
        expect(isPlausibleEmail(bad), isFalse, reason: bad);
      }
    });
  });

  group('traduction des erreurs Supabase Auth', () {
    final cases = <Object, AuthErrorKind>{
      const sb.AuthApiException('x', statusCode: '400', code: 'invalid_credentials'): AuthErrorKind.invalidCredentials,
      const sb.AuthApiException('x', statusCode: '400', code: 'email_not_confirmed'): AuthErrorKind.emailNotConfirmed,
      const sb.AuthApiException('x', statusCode: '422', code: 'same_password'): AuthErrorKind.samePassword,
      const sb.AuthApiException('x', statusCode: '400', code: 'email_address_invalid'): AuthErrorKind.invalidEmail,
      const sb.AuthApiException('x', statusCode: '400', code: 'email_address_not_authorized'):
          AuthErrorKind.emailNotAuthorized,
      const sb.AuthApiException('x', statusCode: '429', code: 'over_email_send_rate_limit'): AuthErrorKind.rateLimited,
      const sb.AuthApiException('x', statusCode: '403', code: 'otp_expired'): AuthErrorKind.linkInvalid,
      const sb.AuthApiException('x', statusCode: '401', code: 'reauthentication_needed'):
          AuthErrorKind.reauthentication,
      const sb.AuthApiException('x', statusCode: '422', code: 'signup_disabled'): AuthErrorKind.signupDisabled,
      const sb.AuthApiException('x', statusCode: '500', code: 'unexpected_failure'): AuthErrorKind.unknown,
      sb.AuthRetryableFetchException(message: 'réseau'): AuthErrorKind.network,
      sb.AuthWeakPasswordException(message: 'faible', statusCode: '422', reasons: ['pwned']):
          AuthErrorKind.weakPassword,
      const SocketException('hors ligne'): AuthErrorKind.network,
      'texte': AuthErrorKind.unknown,
    };
    cases.forEach((error, kind) => test('$error → $kind', () => expect(classifyAuthError(error), kind)));

    test('un message français par catégorie, sans code technique, identique au Web', () {
      expect(authErrorMessages.keys, unorderedEquals(AuthErrorKind.values));
      for (final message in authErrorMessages.values) {
        expect(message, isNot(matches(RegExp(r'[a-z]+_[a-z]+|\b\d{3}\b|error', caseSensitive: false))));
      }
    });
  });

  group('routage selon la session', () {
    const user = AuthUser(id: 'u1', email: 'a@b.bf');
    test('sans session : seules les pages publiques', () {
      const out = AuthState();
      expect(authRedirect(out, '/'), '/connexion');
      expect(authRedirect(out, '/profil'), '/connexion');
      expect(authRedirect(out, '/connexion'), isNull);
      expect(authRedirect(out, '/inscription'), isNull);
      expect(authRedirect(out, '/confidentialite'), isNull);
      expect(authRedirect(out, '/nouveau-mot-de-passe'), '/connexion');
    });

    test('avec session : pas de retour vers les pages d’accès', () {
      const inside = AuthState(user: user);
      expect(authRedirect(inside, '/'), isNull);
      expect(authRedirect(inside, '/connexion'), '/');
      expect(authRedirect(inside, '/nouveau-mot-de-passe'), '/');
      expect(authRedirect(inside, '/confidentialite'), isNull);
    });

    test('lien de réinitialisation : passage obligé par le nouveau mot de passe', () {
      const recovery = AuthState(user: user, passwordRecovery: true);
      expect(authRedirect(recovery, '/'), '/nouveau-mot-de-passe');
      expect(authRedirect(recovery, '/nouveau-mot-de-passe'), isNull);
    });
  });

  group('erreurs de données', () {
    test('codes PostgREST traduits, message brut jamais affiché', () {
      expect(
        classifyDataError(const sb.PostgrestException(message: 'permission denied', code: '42501')).kind,
        DataErrorKind.forbidden,
      );
      expect(
        classifyDataError(const sb.PostgrestException(message: 'x', code: 'PGRST116')).kind,
        DataErrorKind.notFound,
      );
      expect(classifyDataError(const sb.PostgrestException(message: 'x', code: '23514')).kind, DataErrorKind.invalid);
      expect(classifyDataError(const SocketException('x')).kind, DataErrorKind.network);
      expect(classifyDataError(StateError('x')).kind, DataErrorKind.unknown);
      expect(dataErrorMessage(const DataError(DataErrorKind.forbidden)), dataErrorMessages[DataErrorKind.forbidden]);
      expect(dataErrorMessage(Exception('boom')), dataErrorMessages[DataErrorKind.unknown]);
    });

    test('profil lu depuis une ligne, mode inconnu ignoré', () {
      final p = Profile.fromRow({'id': 'u1', 'display_name': 'Awa', 'account_mode': 'pirate'});
      expect(p.displayName, 'Awa');
      expect(p.accountMode, isNull);
      expect(Profile.fromRow({'id': 'u1', 'display_name': null, 'account_mode': 'smm'}).accountMode, AccountMode.smm);
    });
  });
}
