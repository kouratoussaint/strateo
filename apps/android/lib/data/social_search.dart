import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'social.dart';

/// Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048), via l'Edge
/// Function social-search : la clé d'API reste sur le serveur. Réponses revérifiées ici (parité Web).

/// Réseaux dont un profil peut être recherché par son nom (les autres : saisie, capture ou export).
const searchablePlatforms = [Platform.youtube];

class SocialChannel {
  const SocialChannel({
    required this.id,
    required this.name,
    required this.handle,
    required this.description,
    required this.subscribers,
    required this.videos,
  });

  final String id;
  final String name;
  final String? handle;
  final String description;

  /// null : nombre masqué par le profil (N/D).
  final int? subscribers;
  final int? videos;
}

class SocialVideo {
  const SocialVideo({
    required this.id,
    required this.publishedAt,
    required this.title,
    required this.description,
    required this.likes,
    required this.comments,
    required this.views,
  });

  final String id;
  final String publishedAt;
  final String title;
  final String description;
  final int? likes;
  final int? comments;
  final int? views;
}

class SocialRead {
  const SocialRead({
    required this.profile,
    required this.url,
    required this.bannerPresent,
    required this.videos,
    required this.complete,
    required this.fetchedAt,
  });

  final SocialChannel profile;
  final String url;
  final bool? bannerPresent;
  final List<SocialVideo> videos;
  final bool complete;
  final String fetchedAt;
}

enum SocialSearchErrorKind {
  invalid('Saisissez au moins 2 caractères : un nom, @nom ou l’adresse du profil.'),
  notFound('Ce profil est introuvable (supprimé, privé ou adresse inexacte).'),
  quota('Limite de recherches du jour atteinte. Réessayez demain, ou saisissez @nom ou l’adresse exacte du profil.'),
  unavailable(
    'La recherche automatique n’est pas encore activée sur ce serveur. Continuez avec la saisie ou une capture.',
  ),
  upstream('Le réseau n’a pas répondu correctement. Réessayez dans un instant.'),
  network('Pas de connexion : la recherche demande Internet.'),
  auth('Votre session a expiré : reconnectez-vous.');

  const SocialSearchErrorKind(this.message);
  final String message;
}

class SocialSearchError implements Exception {
  const SocialSearchError(this.kind);
  final SocialSearchErrorKind kind;

  @override
  String toString() => 'SocialSearchError(${kind.name})';
}

abstract interface class SocialSearchRepository {
  Future<List<SocialChannel>> search(Platform platform, String query);
  Future<SocialRead> read(Platform platform, String id, String since, String until);
}

Map<String, Object?> _row(Object? v) => v is Map ? v.cast<String, Object?>() : const {};
String _str(Object? v, int max) => v is String ? (v.length > max ? v.substring(0, max) : v) : '';
int? _count(Object? v) => v is int && v >= 0 ? v : null;
final _channelId = RegExp(r'^UC[A-Za-z0-9_-]{22}$');
final _handle = RegExp(r'^@[A-Za-z0-9._-]{3,30}$');

SocialChannel? _channelOf(Object? v) {
  final c = _row(v);
  final id = c['id'];
  if (id is! String || !_channelId.hasMatch(id)) return null;
  final name = _str(c['name'], 200);
  final handle = c['handle'];
  return SocialChannel(
    id: id,
    name: name.isEmpty ? id : name,
    handle: handle is String && _handle.hasMatch(handle) ? handle : null,
    description: _str(c['description'], 5000),
    subscribers: _count(c['subscribers']),
    videos: _count(c['videos']),
  );
}

bool _isDate(String s) => DateTime.tryParse(s) != null;

/// Résultats revérifiés ; null si la forme est inattendue.
List<SocialChannel>? parseSocialResults(Object? v) {
  final results = _row(v)['results'];
  if (results is! List) return null;
  return [for (final r in results) ?_channelOf(r)];
}

/// Lecture revérifiée ; null si la forme est inattendue.
SocialRead? parseSocialRead(Object? v) {
  final r = _row(v);
  final profile = _channelOf(r['profile']);
  final fetchedAt = _str(r['fetchedAt'], 40);
  final complete = r['complete'];
  final videos = r['videos'];
  if (profile == null || complete is! bool || videos is! List || !_isDate(fetchedAt)) return null;
  final p = _row(r['profile']);
  final banner = p['bannerPresent'];
  return SocialRead(
    profile: profile,
    url: _str(p['url'], 200),
    bannerPresent: banner is bool ? banner : null,
    videos: [
      for (final item in videos.take(200))
        if (_row(item) case final x when x['id'] is String && _isDate(_str(x['publishedAt'], 40)))
          SocialVideo(
            id: _str(x['id'], 20),
            publishedAt: _str(x['publishedAt'], 40),
            title: _str(x['title'], 200),
            description: _str(x['description'], 5000),
            likes: _count(x['likes']),
            comments: _count(x['comments']),
            views: _count(x['views']),
          ),
    ],
    complete: complete,
    fetchedAt: fetchedAt,
  );
}

const _kinds = {
  'invalid': SocialSearchErrorKind.invalid,
  'not_found': SocialSearchErrorKind.notFound,
  'quota': SocialSearchErrorKind.quota,
  'unavailable': SocialSearchErrorKind.unavailable,
  'upstream': SocialSearchErrorKind.upstream,
};

/// Erreur du client des fonctions → motif expliqué (parité Web).
SocialSearchError socialSearchErrorOf(Object error) {
  if (error is sb.FunctionsFetchException) return const SocialSearchError(SocialSearchErrorKind.network);
  if (error is sb.FunctionsRelayException) return const SocialSearchError(SocialSearchErrorKind.upstream);
  if (error is sb.FunctionException) {
    if (error.status == 401) return const SocialSearchError(SocialSearchErrorKind.auth);
    final kind = _kinds[_row(error.details)['error']];
    if (kind != null) return SocialSearchError(kind);
    return SocialSearchError(error.status == 404 ? SocialSearchErrorKind.unavailable : SocialSearchErrorKind.upstream);
  }
  return const SocialSearchError(SocialSearchErrorKind.network);
}

class SupabaseSocialSearchRepository implements SocialSearchRepository {
  SupabaseSocialSearchRepository(sb.SupabaseClient client)
    : _invoke = ((body) async => (await client.functions.invoke('social-search', body: body)).data);

  /// Appel remplaçable en test.
  SupabaseSocialSearchRepository.withInvoke(this._invoke);

  final Future<Object?> Function(Map<String, Object?> body) _invoke;

  Future<Object?> _call(Map<String, Object?> body) async {
    try {
      return await _invoke(body);
    } on Object catch (e) {
      throw socialSearchErrorOf(e);
    }
  }

  @override
  Future<List<SocialChannel>> search(Platform platform, String query) async {
    if (!searchablePlatforms.contains(platform)) throw const SocialSearchError(SocialSearchErrorKind.unavailable);
    final results = parseSocialResults(await _call({'action': 'search', 'platform': platform.label, 'query': query}));
    if (results == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return results;
  }

  @override
  Future<SocialRead> read(Platform platform, String id, String since, String until) async {
    if (!searchablePlatforms.contains(platform)) throw const SocialSearchError(SocialSearchErrorKind.unavailable);
    final read = parseSocialRead(
      await _call({'action': 'read', 'platform': platform.label, 'id': id, 'since': since, 'until': until}),
    );
    if (read == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return read;
  }
}
