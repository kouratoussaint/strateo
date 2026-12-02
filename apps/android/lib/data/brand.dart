import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../brand/logo.dart';
import '../offline/read_cache.dart';
import 'profiles.dart';

/// Limites de l'interface (parité Web ; le serveur accepte jusqu'à 12 couleurs).
const paletteMax = 8;
const fontsMax = 6;
const fontNameMax = 80;
const brandNotesMax = 2000;
const brandNameMax = 120;

/// Kit de marque d'un espace (ADR-0033).
class BrandKit {
  const BrandKit({this.brandName, this.palette = const [], this.fonts = const [], this.notes, this.logo});

  /// Nom de la marque tel qu'il doit apparaître (comparé au nom du profil par l'audit, ADR-0054) ; null si non saisi.
  final String? brandName;
  final List<String> palette;
  final List<String> fonts;
  final String? notes;
  final Logo? logo;

  BrandKit withLogo(Logo? value) =>
      BrandKit(brandName: brandName, palette: palette, fonts: fonts, notes: notes, logo: value);

  Map<String, Object?> toJson() => {
    'brandName': brandName,
    'palette': palette,
    'fonts': fonts,
    'notes': notes,
    'logo': logo?.toJson(),
  };
}

abstract interface class BrandRepository {
  /// Kit de l'espace, ou null s'il n'a jamais été renseigné.
  Future<BrandKit?> kit(String workspaceId);

  /// Nom de marque, couleurs, polices et notes (le logo n'est pas modifié).
  Future<void> saveKit(
    String workspaceId, {
    String? brandName,
    required List<String> palette,
    required List<String> fonts,
    String? notes,
  });

  /// Logo du client ; null le retire.
  Future<void> setKitLogo(String workspaceId, Logo? logo);

  /// Logo du préparateur des rapports (propre au compte), ou null.
  Future<Logo?> myLogo(String userId);
  Future<void> setMyLogo(String userId, Logo? logo);
}

final _hex = RegExp(r'^#[0-9A-Fa-f]{6}$');

/// Mêmes règles que les contraintes SQL (le serveur reste juge).
DataError? validateBrandKit({
  String? brandName,
  required List<String> palette,
  required List<String> fonts,
  String? notes,
}) {
  if (palette.length > paletteMax || palette.any((c) => !_hex.hasMatch(c))) {
    return const DataError(DataErrorKind.invalid);
  }
  if (fonts.length > fontsMax || fonts.any((f) => f.trim().isEmpty || f.runes.length > fontNameMax)) {
    return const DataError(DataErrorKind.invalid);
  }
  if (notes != null && notes.runes.length > brandNotesMax) return const DataError(DataErrorKind.invalid);
  if (brandName != null && (brandName.trim().isEmpty || brandName.trim().runes.length > brandNameMax)) {
    return const DataError(DataErrorKind.invalid);
  }
  return null;
}

/// Polices saisies séparées par des virgules : nettoyées, sans doublon, dans l'ordre.
List<String> parseFonts(String text) {
  final seen = <String>{};
  return [
    for (final raw in text.split(','))
      if (raw.trim().replaceAll(RegExp(r'\s+'), ' ') case final name
          when name.isNotEmpty && seen.add(name.toLowerCase()))
        name,
  ];
}

Logo? _logoOf(Object? png, Object? sha) => png is String && sha is String ? Logo(png: png, sha256: sha) : null;
List<String> _strings(Object? v) => v is List
    ? [
        for (final x in v)
          if (x is String) x,
      ]
    : const [];

BrandKit? brandKitFromRow(Map<String, dynamic>? row) => row == null
    ? null
    : BrandKit(
        brandName: row['brand_name'] as String?,
        palette: _strings(row['palette']),
        fonts: _strings(row['fonts']),
        notes: row['notes'] as String?,
        logo: _logoOf(row['logo_png'], row['logo_sha256']),
      );

class SupabaseBrandRepository implements BrandRepository {
  SupabaseBrandRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _kitColumns = 'brand_name, palette, fonts, notes, logo_png, logo_sha256';
  static const _logoColumns = 'logo_png, logo_sha256';

  Future<void> _run(Future<void> Function() action) async {
    try {
      await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<BrandKit?> kit(String workspaceId) => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'brandKit:$workspaceId',
    shape: _kitColumns,
    fetch: () => _client.from('brand_kits').select(_kitColumns).eq('workspace_id', workspaceId).maybeSingle(),
    map: (raw) => brandKitFromRow(rowOf(raw)),
  );

  @override
  Future<void> saveKit(
    String workspaceId, {
    String? brandName,
    required List<String> palette,
    required List<String> fonts,
    String? notes,
  }) {
    final invalid = validateBrandKit(brandName: brandName, palette: palette, fonts: fonts, notes: notes);
    if (invalid != null) return Future.error(invalid);
    return _run(
      () => _client.from('brand_kits').upsert({
        'workspace_id': workspaceId,
        'brand_name': brandName,
        'palette': palette,
        'fonts': fonts,
        'notes': notes,
      }, onConflict: 'workspace_id'),
    );
  }

  @override
  Future<void> setKitLogo(String workspaceId, Logo? logo) => _run(
    () => _client.from('brand_kits').upsert({
      'workspace_id': workspaceId,
      'logo_png': logo?.png,
      'logo_sha256': logo?.sha256,
    }, onConflict: 'workspace_id'),
  );

  @override
  Future<Logo?> myLogo(String userId) => readThrough(
    _cache,
    userId: userId,
    key: 'myLogo',
    shape: _logoColumns,
    fetch: () => _client.from('profile_logos').select(_logoColumns).eq('user_id', userId).maybeSingle(),
    map: (raw) {
      final row = rowOf(raw);
      return row == null ? null : _logoOf(row['logo_png'], row['logo_sha256']);
    },
  );

  @override
  Future<void> setMyLogo(String userId, Logo? logo) => _run(
    () async => logo == null
        ? await _client.from('profile_logos').delete().eq('user_id', userId)
        : await _client.from('profile_logos').upsert({
            'user_id': userId,
            'logo_png': logo.png,
            'logo_sha256': logo.sha256,
          }, onConflict: 'user_id'),
  );
}
