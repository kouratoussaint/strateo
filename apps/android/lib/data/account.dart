import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'profiles.dart';

/// Phrase à saisir pour confirmer la suppression du compte (vérifiée aussi par le serveur), parité Web.
const deleteAccountConfirmation = 'SUPPRIMER';

abstract interface class AccountRepository {
  /// Supprime le compte, ses espaces et ses adhésions (delete_my_account, ADR-0027).
  Future<void> deleteAccount(String confirmation);

  /// Supprime un espace dont l'appelant est propriétaire ; confirmation par le nom exact (delete_workspace).
  Future<void> deleteWorkspace(String workspaceId, String confirmName);
}

class SupabaseAccountRepository implements AccountRepository {
  SupabaseAccountRepository(this._client);

  final sb.SupabaseClient _client;

  Future<void> _run(Future<Object?> Function() action) async {
    try {
      await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<void> deleteAccount(String confirmation) =>
      _run(() => _client.rpc<Object?>('delete_my_account', params: {'p_confirm': confirmation}));

  @override
  Future<void> deleteWorkspace(String workspaceId, String confirmName) => _run(
    () => _client.rpc<Object?>('delete_workspace', params: {'p_workspace': workspaceId, 'p_confirm_name': confirmName}),
  );
}
