import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';

import 'profiles.dart';

enum WorkspaceType { business, creator, client, prospect }

const workspaceTypeLabels = {
  WorkspaceType.business: 'Entreprise',
  WorkspaceType.creator: 'Créateur',
  WorkspaceType.client: 'Client',
  WorkspaceType.prospect: 'Prospect',
};

class WorkspaceSummary {
  const WorkspaceSummary({
    required this.id,
    required this.name,
    required this.type,
    this.archived = false,
    this.sectorId,
    this.country,
    this.city,
  });

  final String id;
  final String name;
  final WorkspaceType type;
  final bool archived;
  final String? sectorId;
  final String? country;
  final String? city;

  static WorkspaceSummary fromRow(Map<String, Object?> row) {
    final raw = row['business_profiles'];
    final bp = switch (raw) {
      final Map<String, Object?> m => m,
      final List<Object?> l when l.isNotEmpty && l.first is Map<String, Object?> => l.first! as Map<String, Object?>,
      _ => null,
    };
    return WorkspaceSummary(
      id: row['id']! as String,
      name: row['name']! as String,
      type: WorkspaceType.values.byName(row['type']! as String),
      archived: row['status'] == 'archived',
      sectorId: bp?['sector_id'] as String?,
      country: bp?['country'] as String?,
      city: bp?['city'] as String?,
    );
  }
}

class Sector {
  const Sector(this.id, this.label);

  final String id;
  final String label;
}

class SetupWorkspaceInput {
  const SetupWorkspaceInput({
    required this.id,
    required this.name,
    required this.type,
    required this.sectorId,
    required this.country,
    required this.city,
    required this.timezone,
  });

  /// Identifiant choisi par le client : une nouvelle tentative renvoie le même espace (idempotence).
  final String id;
  final String name;
  final WorkspaceType type;
  final String sectorId;
  final String country;
  final String? city;
  final String timezone;
}

const workspaceNameMax = 120;
const cityMax = 120;

/// Contrôles identiques à ceux de la fonction SQL setup_workspace (le serveur reste juge).
DataError? validateSetup(SetupWorkspaceInput input) {
  final name = input.name.trim();
  if (name.isEmpty || name.runes.length > workspaceNameMax) return const DataError(DataErrorKind.invalid);
  if (!RegExp(r'^[A-Z]{2}$').hasMatch(input.country)) return const DataError(DataErrorKind.invalid);
  if (input.city != null && input.city!.trim().runes.length > cityMax) return const DataError(DataErrorKind.invalid);
  return null;
}

abstract interface class WorkspaceRepository {
  /// Espaces dont l'utilisateur est membre (la RLS filtre côté serveur).
  Future<List<WorkspaceSummary>> listMine();
  Future<String> setup(SetupWorkspaceInput input);
  Future<List<Sector>> sectors();
}

class SupabaseWorkspaceRepository implements WorkspaceRepository {
  SupabaseWorkspaceRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _listColumns = 'id, name, type, status, business_profiles(sector_id, country, city)';

  @override
  Future<List<WorkspaceSummary>> listMine() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'workspaces',
    shape: _listColumns,
    fetch: () => _client.from('workspaces').select(_listColumns).order('created_at', ascending: true),
    map: (raw) => [for (final r in rowsOf(raw)) WorkspaceSummary.fromRow(r)],
  );

  @override
  Future<String> setup(SetupWorkspaceInput input) async {
    final invalid = validateSetup(input);
    if (invalid != null) throw invalid;
    final city = input.city?.trim();
    try {
      final id = await _client.rpc<String>(
        'setup_workspace',
        params: {
          'p_id': input.id,
          'p_name': input.name.trim(),
          'p_type': input.type.name,
          'p_sector': input.sectorId,
          'p_country': input.country,
          'p_city': city == null || city.isEmpty ? null : city,
          'p_timezone': input.timezone,
        },
      );
      return id;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<List<Sector>> sectors() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'sectors',
    shape: 'id, label',
    fetch: () => _client.from('sectors').select('id, label').order('position', ascending: true),
    map: (raw) => [for (final r in rowsOf(raw)) Sector(r['id']! as String, r['label']! as String)],
  );
}
