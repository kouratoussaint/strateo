import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../offline/read_cache.dart';

/// Clés des versions publiées par l'administration (ADR-0038).
const versionKeys = ['android_min', 'android_latest', 'web_min'];
final versionPattern = RegExp(r'^\d{1,4}\.\d{1,4}\.\d{1,4}$');

/// Comparaison de versions X.Y.Z (numérique, champ par champ) ; null si l'une est mal formée. Parité TypeScript.
int? compareVersions(String a, String b) {
  if (!versionPattern.hasMatch(a) || !versionPattern.hasMatch(b)) return null;
  final x = a.split('.').map(int.parse).toList();
  final y = b.split('.').map(int.parse).toList();
  for (var i = 0; i < 3; i++) {
    final d = x[i] - y[i];
    if (d != 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

enum UpdateKind { required, available }

/// « Nécessaire » sous la version minimale publiée, « disponible » sous la dernière (Android seulement).
({UpdateKind kind, String version})? updateStatus(String current, Map<String, String> published, String platform) {
  final min = published[platform == 'web' ? 'web_min' : 'android_min'];
  if (min != null && (compareVersions(current, min) ?? 0) < 0) return (kind: UpdateKind.required, version: min);
  final latest = platform == 'android' ? published['android_latest'] : null;
  if (latest != null && (compareVersions(current, latest) ?? 0) < 0) {
    return (kind: UpdateKind.available, version: latest);
  }
  return null;
}

abstract interface class SettingsRepository {
  /// Versions publiées par l'administration (réglage public), vides si aucune ; relues sans réseau.
  Future<Map<String, String>> publishedVersions();
}

Map<String, String> versionsFromValue(Object? value) {
  final v = value is Map ? value : const {};
  return {
    for (final k in versionKeys)
      if (v[k] case final String s when versionPattern.hasMatch(s)) k: s,
  };
}

class SupabaseSettingsRepository implements SettingsRepository {
  SupabaseSettingsRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;

  @override
  Future<Map<String, String>> publishedVersions() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'publishedVersions',
    shape: 'value',
    fetch: () => _client.from('app_settings').select('value').eq('key', 'app.versions').maybeSingle(),
    map: (raw) => versionsFromValue(raw is Map ? raw['value'] : null),
  );
}
