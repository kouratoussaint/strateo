import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:path_provider/path_provider.dart';

import '../data/profiles.dart';

/// Durée de conservation d'une copie (parité Web, ADR-0031).
const readCacheMaxAge = Duration(days: 7);

/// Nombre maximal de copies gardées (les plus anciennes sont retirées).
const readCacheMaxEntries = 200;

/// Copie d'une lecture : réponse brute du serveur (JSON), éventuellement vide (`null` : aucune donnée).
class CachedRead {
  const CachedRead(this.data);

  final Object? data;
}

/// Copie sur l'appareil des lectures réussies, propre à chaque compte (ADR-0031, parité Android).
///
/// Chaque copie porte la « forme » de la requête (colonnes demandées) : une copie écrite par une version qui demandait
/// d'autres colonnes est ignorée.
abstract interface class ReadCache {
  /// Réseau disponible selon l'appareil : sans réseau, la copie est relue sans attendre l'échec des tentatives.
  Future<bool> isOnline();

  Future<CachedRead?> get(String userId, String key, String shape);
  Future<void> put(String userId, String key, String shape, Object? data);
  Future<void> remove(String userId, String key);

  /// Supprime toutes les copies (déconnexion).
  Future<void> clear();
}

class _Entry {
  const _Entry(this.userId, this.key, this.shape, this.savedAt, this.data);

  factory _Entry.fromJson(Map<String, Object?> json) => _Entry(
    json['u']! as String,
    json['k']! as String,
    json['s']! as String,
    DateTime.fromMillisecondsSinceEpoch(json['t']! as int, isUtc: true),
    json['d'],
  );

  final String userId;
  final String key;
  final String shape;
  final DateTime savedAt;
  final Object? data;

  String get id => '$userId|$key';

  Map<String, Object?> toJson() => {'u': userId, 'k': key, 's': shape, 't': savedAt.millisecondsSinceEpoch, 'd': data};
}

/// Règles communes : expiration, forme, plafond.
abstract class _RulesCache implements ReadCache {
  _RulesCache(DateTime Function()? now, Future<bool> Function()? isOnline)
    : _now = now ?? DateTime.now,
      _isOnline = isOnline ?? (() async => true);

  final DateTime Function() _now;
  final Future<bool> Function() _isOnline;

  @override
  Future<bool> isOnline() => _isOnline();

  Future<Map<String, _Entry>> _load();
  Future<void> _save(Map<String, _Entry> entries);
  Future<T> _locked<T>(Future<T> Function() action);

  bool _fresh(_Entry e) => _now().difference(e.savedAt) <= readCacheMaxAge;

  @override
  Future<CachedRead?> get(String userId, String key, String shape) => _locked(() async {
    final e = (await _load())['$userId|$key'];
    if (e == null || e.shape != shape || !_fresh(e)) return null;
    return CachedRead(e.data);
  });

  @override
  Future<void> put(String userId, String key, String shape, Object? data) => _locked(() async {
    final all = await _load();
    // Copie au format JSON (identique à ce qui est relu du fichier) ; une donnée non sérialisable n'est pas copiée.
    final entry = _Entry(userId, key, shape, _now().toUtc(), jsonDecode(jsonEncode(data)));
    all.remove(entry.id);
    all[entry.id] = entry;
    all.removeWhere((_, e) => !_fresh(e));
    if (all.length > readCacheMaxEntries) {
      final oldest = all.values.toList()..sort((a, b) => a.savedAt.compareTo(b.savedAt));
      for (final e in oldest.take(all.length - readCacheMaxEntries)) {
        all.remove(e.id);
      }
    }
    await _save(all);
  });

  @override
  Future<void> remove(String userId, String key) => _locked(() async {
    final all = await _load();
    if (all.remove('$userId|$key') != null) await _save(all);
  });
}

/// En mémoire (tests, ou si le stockage de l'appareil est indisponible).
class MemoryReadCache extends _RulesCache {
  MemoryReadCache({DateTime Function()? now, Future<bool> Function()? isOnline}) : super(now, isOnline);

  Map<String, _Entry> _entries = {};

  int get length => _entries.length;

  @override
  Future<Map<String, _Entry>> _load() async => Map.of(_entries);

  @override
  Future<void> _save(Map<String, _Entry> entries) async => _entries = Map.of(entries);

  @override
  Future<T> _locked<T>(Future<T> Function() action) => action();

  @override
  Future<void> clear() async => _entries = {};
}

/// Fichier `read_cache.json` du dossier privé de l'application (inaccessible aux autres applications).
class FileReadCache extends _RulesCache {
  FileReadCache({Future<Directory> Function()? directory, DateTime Function()? now, Future<bool> Function()? isOnline})
    : _directory = directory ?? getApplicationSupportDirectory,
      super(now, isOnline);

  final Future<Directory> Function() _directory;
  Future<void> _lock = Future.value();

  Future<File> get _file async => File('${(await _directory()).path}/read_cache.json');

  @override
  Future<Map<String, _Entry>> _load() async {
    final f = await _file;
    if (!f.existsSync()) return {};
    try {
      final list = (jsonDecode(await f.readAsString()) as Map<String, Object?>)['entries']! as List<Object?>;
      final entries = list.cast<Map<String, Object?>>().map(_Entry.fromJson);
      return {for (final e in entries) e.id: e};
    } on Object {
      // Copie illisible : simplement abandonnée (elle ne contient que des données relues du serveur).
      await f.delete().catchError((_) => f);
      return {};
    }
  }

  @override
  Future<void> _save(Map<String, _Entry> entries) async {
    final f = await _file;
    final tmp = File('${f.path}.tmp');
    await tmp.writeAsString(
      jsonEncode({
        'v': 1,
        'entries': [for (final e in entries.values) e.toJson()],
      }),
      flush: true,
    );
    await tmp.rename(f.path);
  }

  /// Opérations sérialisées : pas d'écriture concurrente du fichier.
  @override
  Future<T> _locked<T>(Future<T> Function() action) {
    final result = _lock.then((_) => action());
    _lock = result.then((_) {}, onError: (_) {});
    return result;
  }

  @override
  Future<void> clear() => _locked(() async {
    final f = await _file;
    if (f.existsSync()) await f.delete();
  });
}

/// Lecture réseau d'abord. Réussie : la réponse brute est copiée pour ce compte. Réseau absent (connu de l'appareil,
/// ou échec de connexion) : la dernière copie (7 jours au plus, même forme) est relue. Les autres erreurs ne sont
/// jamais masquées. Une donnée introuvable sur le serveur (supprimée) retire sa copie.
Future<T> readThrough<T>(
  ReadCache cache, {
  required String? userId,
  required String key,
  required String shape,
  required Future<Object?> Function() fetch,
  required T Function(Object? raw) map,
}) async {
  // Appareil hors ligne : inutile d'attendre les nouvelles tentatives du client (plusieurs secondes).
  if (userId != null && !await cache.isOnline().catchError((Object _) => true)) {
    final cached = await cache.get(userId, key, shape).catchError((Object _) => null);
    if (cached != null) return map(cached.data);
    throw const DataError(DataErrorKind.network);
  }
  Object? raw;
  try {
    raw = await fetch();
  } on Object catch (e) {
    final error = e is DataError ? e : classifyDataError(e);
    if (error.kind == DataErrorKind.network && userId != null) {
      final cached = await cache.get(userId, key, shape).catchError((Object _) => null);
      if (cached != null) return map(cached.data);
    }
    throw error;
  }
  final T value;
  try {
    value = map(raw);
  } on DataError catch (e) {
    if (e.kind == DataErrorKind.notFound && userId != null) await cache.remove(userId, key).catchError((Object _) {});
    rethrow;
  }
  if (userId != null) await cache.put(userId, key, shape, raw).catchError((Object _) {});
  return value;
}

/// Lignes d'une réponse (relue du serveur ou de la copie sur l'appareil).
List<Map<String, dynamic>> rowsOf(Object? raw) => [
  for (final r in raw! as List<Object?>) Map<String, dynamic>.from(r! as Map),
];

/// Ligne d'une réponse, ou aucune (`null`).
Map<String, dynamic>? rowOf(Object? raw) => raw == null ? null : Map<String, dynamic>.from(raw as Map);
