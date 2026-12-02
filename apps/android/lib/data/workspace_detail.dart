import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';

import 'profiles.dart';
import 'social.dart';
import 'workspaces.dart';

enum MemberRole { owner, manager, collaborator, viewer }

class BusinessProfile {
  const BusinessProfile({
    required this.sectorId,
    required this.country,
    required this.timezone,
    this.city,
    this.description,
    this.audience,
    this.contactEmail,
    this.contactPhone,
    this.website,
  });

  final String sectorId;
  final String country;
  final String? city;
  final String timezone;
  final String? description;
  final String? audience;
  final String? contactEmail;
  final String? contactPhone;
  final String? website;
}

enum ObjectiveStatus {
  active('En cours'),
  achieved('Atteint'),
  abandoned('Abandonné');

  const ObjectiveStatus(this.label);
  final String label;
}

class Objective {
  const Objective({
    required this.id,
    required this.objective,
    this.metric,
    this.target,
    this.deadline,
    this.status = ObjectiveStatus.active,
  });

  final String id;
  final String objective;
  final String? metric;

  /// null = cible non chiffrée (jamais 0 par défaut).
  final double? target;

  /// Date AAAA-MM-JJ.
  final String? deadline;
  final ObjectiveStatus status;
}

class SocialAccount {
  const SocialAccount({required this.id, required this.platform, required this.profileUrl, this.handle});

  final String id;
  final Platform platform;
  final String profileUrl;
  final String? handle;
}

class WorkspaceDetail {
  const WorkspaceDetail({
    required this.id,
    required this.name,
    required this.type,
    required this.archived,
    required this.role,
    required this.profile,
    required this.objectives,
    required this.socialAccounts,
  });

  final String id;
  final String name;
  final WorkspaceType type;
  final bool archived;
  final MemberRole? role;
  final BusinessProfile? profile;
  final List<Objective> objectives;
  final List<SocialAccount> socialAccounts;

  /// Saisie du travail (audits, plans, tâches) sur un espace actif, comme private.can_write.
  bool get canWrite =>
      !archived && (role == MemberRole.owner || role == MemberRole.manager || role == MemberRole.collaborator);

  /// Gestion de l'espace (propriétaire ou manager) sur un espace actif, comme private.can_manage.
  bool get canManage => !archived && (role == MemberRole.owner || role == MemberRole.manager);
}

const descriptionMax = 2000;
const audienceMax = 1000;
const objectiveMax = 300;
const metricMax = 120;

final _email = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');
final _phone = RegExp(r'^\+?[0-9 ().-]{6,30}$');

/// Contrôles identiques aux contraintes SQL (le serveur reste juge).
DataError? validateProfile(BusinessProfile p) {
  bool tooLong(String? v, int max) => v != null && v.runes.length > max;
  if (!RegExp(r'^[A-Z]{2}$').hasMatch(p.country)) return const DataError(DataErrorKind.invalid);
  if (tooLong(p.city, cityMax) || tooLong(p.description, descriptionMax) || tooLong(p.audience, audienceMax)) {
    return const DataError(DataErrorKind.invalid);
  }
  if (p.contactEmail != null && !_email.hasMatch(p.contactEmail!)) return const DataError(DataErrorKind.invalid);
  if (p.contactPhone != null && !_phone.hasMatch(p.contactPhone!)) return const DataError(DataErrorKind.invalid);
  if (p.website != null &&
      (!RegExp(r'^https?://', caseSensitive: false).hasMatch(p.website!) || p.website!.length > 500)) {
    return const DataError(DataErrorKind.invalid);
  }
  return null;
}

DataError? validateObjective({required String objective, String? metric, double? target, String? deadline}) {
  final text = objective.trim();
  if (text.isEmpty || text.runes.length > objectiveMax) return const DataError(DataErrorKind.invalid);
  if (metric != null && metric.runes.length > metricMax) return const DataError(DataErrorKind.invalid);
  if (target != null && (!target.isFinite || target < 0)) return const DataError(DataErrorKind.invalid);
  if (deadline != null && !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(deadline)) {
    return const DataError(DataErrorKind.invalid);
  }
  return null;
}

bool isValidEmail(String v) => _email.hasMatch(v);
bool isValidPhone(String v) => _phone.hasMatch(v);

abstract interface class WorkspaceDetailRepository {
  Future<WorkspaceDetail> get(String workspaceId, String userId);
  Future<void> rename(String workspaceId, String name);
  Future<void> updateProfile(String workspaceId, BusinessProfile profile);
  Future<void> addObjective(
    String workspaceId, {
    required String objective,
    String? metric,
    double? target,
    String? deadline,
  });
  Future<void> setObjectiveStatus(String workspaceId, String objectiveId, ObjectiveStatus status);
  Future<void> deleteObjective(String workspaceId, String objectiveId);
  Future<void> addSocialAccount(
    String workspaceId, {
    required Platform platform,
    required String profileUrl,
    String? handle,
  });
  Future<void> deleteSocialAccount(String workspaceId, String accountId);
  Future<void> convertProspect(String workspaceId);
  Future<void> setArchived(String workspaceId, {required bool archived});
}

String? _nonEmpty(String? v) => v == null || v.trim().isEmpty ? null : v.trim();

WorkspaceDetail workspaceDetailFromRow(Map<String, Object?> row, MemberRole? role) {
  final rawBp = row['business_profiles'];
  final bp = switch (rawBp) {
    final Map<String, Object?> m => m,
    final List<Object?> l when l.isNotEmpty && l.first is Map<String, Object?> => l.first! as Map<String, Object?>,
    _ => null,
  };
  final objectives = [
    for (final o in (row['business_objectives'] as List<Object?>? ?? const []).cast<Map<String, Object?>>())
      (
        created: o['created_at'] as String? ?? '',
        value: Objective(
          id: o['id']! as String,
          objective: o['objective']! as String,
          metric: o['metric'] as String?,
          // numeric PostgreSQL : nombre ou texte ; absent = N/D, jamais 0.
          target: switch (o['target']) {
            final num n => n.toDouble(),
            final String s => double.tryParse(s),
            _ => null,
          },
          deadline: o['deadline'] as String?,
          status: ObjectiveStatus.values.byName(o['status']! as String),
        ),
      ),
  ]..sort((a, b) => a.created.compareTo(b.created));
  return WorkspaceDetail(
    id: row['id']! as String,
    name: row['name']! as String,
    type: WorkspaceType.values.byName(row['type']! as String),
    archived: row['status'] == 'archived',
    role: role,
    profile: bp == null
        ? null
        : BusinessProfile(
            sectorId: bp['sector_id'] as String? ?? 'general',
            country: bp['country'] as String? ?? 'BF',
            city: bp['city'] as String?,
            timezone: bp['timezone'] as String? ?? 'Africa/Ouagadougou',
            description: bp['description'] as String?,
            audience: bp['audience'] as String?,
            contactEmail: bp['contact_email'] as String?,
            contactPhone: bp['contact_phone'] as String?,
            website: bp['website'] as String?,
          ),
    objectives: [for (final o in objectives) o.value],
    socialAccounts: [
      for (final a in (row['social_accounts'] as List<Object?>? ?? const []).cast<Map<String, Object?>>())
        if (a['status'] != 'archived' && Platform.fromLabel(a['platform'] as String?) != null)
          SocialAccount(
            id: a['id']! as String,
            platform: Platform.fromLabel(a['platform'] as String?)!,
            profileUrl: a['profile_url']! as String,
            handle: a['handle'] as String?,
          ),
    ],
  );
}

class SupabaseWorkspaceDetailRepository implements WorkspaceDetailRepository {
  SupabaseWorkspaceDetailRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _columns =
      'id, name, type, status, business_profiles(*), '
      'business_objectives(id, objective, metric, target, deadline, status, created_at), '
      'social_accounts(id, platform, profile_url, handle, status)';

  Future<T> _run<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<WorkspaceDetail> get(String workspaceId, String userId) => readThrough(
    _cache,
    userId: userId,
    key: 'workspace:$workspaceId',
    shape: '$_columns | role',
    fetch: () async {
      final row = await _client.from('workspaces').select(_columns).eq('id', workspaceId).maybeSingle();
      if (row == null) return {'workspace': null};
      final member = await _client
          .from('workspace_members')
          .select('role')
          .eq('workspace_id', workspaceId)
          .eq('user_id', userId)
          .eq('status', 'active')
          .maybeSingle();
      return {'workspace': row, 'role': member?['role']};
    },
    map: (raw) {
      final data = rowOf(raw)!;
      final row = rowOf(data['workspace']);
      if (row == null) throw const DataError(DataErrorKind.notFound);
      final role = MemberRole.values.where((r) => r.name == data['role']).firstOrNull;
      return workspaceDetailFromRow(row, role);
    },
  );

  @override
  Future<void> rename(String workspaceId, String name) => _run(() async {
    final value = name.trim();
    if (value.isEmpty || value.runes.length > workspaceNameMax) throw const DataError(DataErrorKind.invalid);
    await _client.from('workspaces').update({'name': value}).eq('id', workspaceId);
  });

  @override
  Future<void> updateProfile(String workspaceId, BusinessProfile p) => _run(() async {
    final clean = BusinessProfile(
      sectorId: p.sectorId,
      country: p.country,
      timezone: p.timezone,
      city: _nonEmpty(p.city),
      description: _nonEmpty(p.description),
      audience: _nonEmpty(p.audience),
      contactEmail: _nonEmpty(p.contactEmail),
      contactPhone: _nonEmpty(p.contactPhone),
      website: _nonEmpty(p.website),
    );
    final invalid = validateProfile(clean);
    if (invalid != null) throw invalid;
    await _client.from('business_profiles').upsert({
      'workspace_id': workspaceId,
      'sector_id': clean.sectorId,
      'country': clean.country,
      'city': clean.city,
      'timezone': clean.timezone,
      'description': clean.description,
      'audience': clean.audience,
      'contact_email': clean.contactEmail,
      'contact_phone': clean.contactPhone,
      'website': clean.website,
    }, onConflict: 'workspace_id');
  });

  @override
  Future<void> addObjective(
    String workspaceId, {
    required String objective,
    String? metric,
    double? target,
    String? deadline,
  }) => _run(() async {
    final invalid = validateObjective(
      objective: objective,
      metric: _nonEmpty(metric),
      target: target,
      deadline: deadline,
    );
    if (invalid != null) throw invalid;
    await _client.from('business_objectives').insert({
      'workspace_id': workspaceId,
      'objective': objective.trim(),
      'metric': _nonEmpty(metric),
      'target': target,
      'deadline': deadline,
    });
  });

  @override
  Future<void> setObjectiveStatus(String workspaceId, String objectiveId, ObjectiveStatus status) => _run(
    () => _client
        .from('business_objectives')
        .update({'status': status.name})
        .eq('id', objectiveId)
        .eq('workspace_id', workspaceId),
  );

  @override
  Future<void> deleteObjective(String workspaceId, String objectiveId) =>
      _run(() => _client.from('business_objectives').delete().eq('id', objectiveId).eq('workspace_id', workspaceId));

  @override
  Future<void> addSocialAccount(
    String workspaceId, {
    required Platform platform,
    required String profileUrl,
    String? handle,
  }) => _run(() async {
    final check = checkProfileUrl(platform, profileUrl);
    final url = check.url;
    if (url == null) throw const DataError(DataErrorKind.invalid);
    final h = _nonEmpty(handle);
    if (h != null && h.runes.length > handleMax) throw const DataError(DataErrorKind.invalid);
    await _client.from('social_accounts').insert({
      'workspace_id': workspaceId,
      'platform': platform.label,
      'profile_url': url,
      'handle': h,
    });
  });

  @override
  Future<void> deleteSocialAccount(String workspaceId, String accountId) =>
      _run(() => _client.from('social_accounts').delete().eq('id', accountId).eq('workspace_id', workspaceId));

  @override
  Future<void> convertProspect(String workspaceId) =>
      _run(() => _client.rpc<void>('convert_prospect_to_client', params: {'p_workspace': workspaceId}));

  @override
  Future<void> setArchived(String workspaceId, {required bool archived}) => _run(
    () => _client.rpc<void>('set_workspace_archived', params: {'p_workspace': workspaceId, 'p_archived': archived}),
  );
}
