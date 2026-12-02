import 'dart:async';
import 'dart:io';

import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';

/// Modes de compte (profiles.account_mode) ; l'agence est simplifiée en V1.
enum AccountMode { business, creator, smm, agency }

class Profile {
  const Profile({required this.id, this.displayName, this.accountMode});

  final String id;
  final String? displayName;

  /// null tant que le mode n'a pas été choisi à l'onboarding.
  final AccountMode? accountMode;

  static Profile fromRow(Map<String, Object?> row) => Profile(
    id: row['id']! as String,
    displayName: row['display_name'] as String?,
    accountMode: AccountMode.values.where((m) => m.name == row['account_mode']).firstOrNull,
  );
}

const displayNameMax = 80;

const accountModeLabels = {
  AccountMode.business: 'Entreprise',
  AccountMode.creator: 'Créateur de contenu',
  AccountMode.smm: 'Social Media Manager',
  AccountMode.agency: 'Agence',
};

enum DataErrorKind { network, forbidden, notFound, invalid, duplicate, conflict, unknown }

class DataError implements Exception {
  const DataError(this.kind);
  final DataErrorKind kind;

  @override
  String toString() => 'DataError($kind)';
}

const dataErrorMessages = {
  DataErrorKind.network: 'Connexion impossible. Vérifiez votre accès à Internet puis réessayez.',
  DataErrorKind.forbidden: 'Accès refusé. Reconnectez-vous si le problème persiste.',
  DataErrorKind.notFound: 'Élément introuvable.',
  DataErrorKind.invalid: 'Valeur refusée : vérifiez la saisie.',
  DataErrorKind.duplicate: 'Cet élément existe déjà.',
  DataErrorKind.conflict:
      'Cet élément a été modifié entre-temps (autre appareil ou autre membre) : la version à jour est affichée.',
  DataErrorKind.unknown: 'Une erreur inattendue est survenue. Réessayez dans un instant.',
};

String dataErrorMessage(Object? error) => dataErrorMessages[error is DataError ? error.kind : DataErrorKind.unknown]!;

/// Erreur PostgREST ou réseau → catégorie affichable (jamais le message brut du serveur).
DataError classifyDataError(Object error) {
  if (error is SocketException || error is TimeoutException) return const DataError(DataErrorKind.network);
  // Le client HTTP de Supabase enveloppe les erreurs de connexion (ClientException) : réseau absent ou perdu.
  final text = error.toString();
  if (text.contains('ClientException') || text.contains('SocketException') || text.contains('Failed host lookup')) {
    return const DataError(DataErrorKind.network);
  }
  if (error is sb.PostgrestException) {
    final code = error.code ?? '';
    if (code == '42501' || code == 'PGRST301') return const DataError(DataErrorKind.forbidden);
    if (code == 'PGRST116') return const DataError(DataErrorKind.notFound);
    if (code == '23505') return const DataError(DataErrorKind.duplicate);
    if (code.startsWith('22') || code.startsWith('23')) return const DataError(DataErrorKind.invalid);
  }
  return const DataError(DataErrorKind.unknown);
}

abstract interface class ProfileRepository {
  Future<Profile> get(String userId);
  Future<Profile> updateDisplayName(String userId, String displayName);
  Future<Profile> setAccountMode(String userId, AccountMode mode);
}

class SupabaseProfileRepository implements ProfileRepository {
  SupabaseProfileRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _columns = 'id, display_name, account_mode';

  @override
  Future<Profile> get(String userId) => readThrough(
    _cache,
    userId: userId,
    key: 'profile',
    shape: _columns,
    fetch: () => _client.from('profiles').select(_columns).eq('id', userId).single(),
    map: (raw) => Profile.fromRow(rowOf(raw)!),
  );

  @override
  Future<Profile> updateDisplayName(String userId, String displayName) async {
    final value = displayName.trim();
    if (value.isEmpty || value.runes.length > displayNameMax) throw const DataError(DataErrorKind.invalid);
    try {
      final row = await _client
          .from('profiles')
          .update({'display_name': value})
          .eq('id', userId)
          .select(_columns)
          .single();
      return Profile.fromRow(row);
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<Profile> setAccountMode(String userId, AccountMode mode) async {
    try {
      final row = await _client
          .from('profiles')
          .update({'account_mode': mode.name})
          .eq('id', userId)
          .select(_columns)
          .single();
      return Profile.fromRow(row);
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }
}
