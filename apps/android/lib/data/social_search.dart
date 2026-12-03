import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import 'social.dart';

/// Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048), via l'Edge
/// Function social-search : la clé d'API reste sur le serveur. Réponses revérifiées ici (parité Web).

/// Réseaux lus automatiquement (les autres : saisie, capture ou export). Facebook : ADR-0056.
const searchablePlatforms = [Platform.youtube, Platform.facebook];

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
  auth('Votre session a expiré : reconnectez-vous.'),
  expired('La connexion Facebook a expiré ou a été annulée. Reconnectez la Page.'),
  forbidden(
    'Facebook refuse l’accès à cette Page. Tant que Meta n’a pas validé l’application Stratéo, seules les Pages dont '
    'l’administrateur est testeur de l’application sont accessibles : connectez la Page avec son compte administrateur.',
  ),
  pending('Connexion Facebook en attente : terminez-la dans la fenêtre de Facebook.');

  const SocialSearchErrorKind(this.message);
  final String message;

  /// Message propre au réseau : Facebook se lit par l'adresse de la Page (parité Web).
  String messageFor(Platform platform) =>
      platform == Platform.facebook ? (_facebookMessages[this] ?? message) : message;
}

const _facebookMessages = {
  SocialSearchErrorKind.invalid:
      'Saisissez l’adresse de la Page (facebook.com/…), son @nom ou son identifiant. La recherche par nom attend la '
      'validation de Meta.',
  SocialSearchErrorKind.unavailable:
      'Facebook n’est pas encore activé sur ce serveur (application Meta à configurer). Continuez avec la saisie ou une '
      'capture.',
  SocialSearchErrorKind.notFound: 'Cette Page est introuvable (supprimée, non publiée ou adresse inexacte).',
};

/// Page Facebook trouvée ou gérée (ADR-0056).
class FacebookPage {
  const FacebookPage({
    required this.id,
    required this.name,
    required this.username,
    required this.category,
    required this.about,
    required this.followers,
  });

  final String id;
  final String name;
  final String? username;
  final String? category;
  final String about;

  /// null : nombre absent (N/D).
  final int? followers;
}

enum FacebookFormat { text, photo, video, carousel, link }

class FacebookPost {
  const FacebookPost({
    required this.id,
    required this.publishedAt,
    required this.message,
    required this.format,
    required this.reactions,
    required this.comments,
    required this.shares,
    required this.viewers,
  });

  final String id;
  final String publishedAt;
  final String message;
  final FacebookFormat? format;
  final int? reactions;
  final int? comments;
  final int? shares;

  /// Vues uniques mesurées par Meta : Page connectée seulement, sinon null (N/D).
  final int? viewers;
}

class FacebookRead {
  const FacebookRead({
    required this.page,
    required this.url,
    required this.website,
    required this.coverPresent,
    required this.picturePresent,
    required this.posts,
    required this.complete,
    required this.insights,
    required this.fetchedAt,
  });

  final FacebookPage page;
  final String url;
  final String? website;
  final bool? coverPresent;
  final bool? picturePresent;
  final List<FacebookPost> posts;
  final bool complete;

  /// Statistiques de la Page lues (Page connectée).
  final bool insights;
  final String fetchedAt;
}

/// Connexion Facebook en cours : adresse de la fenêtre de Facebook et identifiant de la connexion.
typedef FacebookLogin = ({String url, String connection});

abstract interface class FacebookRepository {
  /// [origin] : null sur Android (pas de redirection ; la page de Facebook invite à revenir dans l'application).
  Future<FacebookLogin> connect(String? origin);

  /// Pages gérées autorisées ; erreur « pending » tant que la connexion n'est pas terminée.
  Future<List<FacebookPage>> pages(String connection);
  Future<void> disconnect(String connection);
  Future<List<FacebookPage>> search(String query);
  Future<FacebookRead> read(String id, String since, String until, String? connection);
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
  FacebookRepository get facebook;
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

final _pageId = RegExp(r'^\d{5,25}$');
final _postId = RegExp(r'^\d{5,25}_\d{5,25}$');
final _username = RegExp(r'^[A-Za-z0-9.]{5,50}$');
final _facebookUrl = RegExp(r'^https://www\.facebook\.com/');
final _connection = RegExp(r'^[A-Za-z0-9_-]{32}$');

String? _orNull(String s) => s.isEmpty ? null : s;
bool? _bool(Object? v) => v is bool ? v : null;

FacebookPage? _pageOf(Object? v) {
  final p = _row(v);
  final id = p['id'];
  if (id is! String || !_pageId.hasMatch(id)) return null;
  final name = _str(p['name'], 200);
  final username = p['username'];
  return FacebookPage(
    id: id,
    name: name.isEmpty ? id : name,
    username: username is String && _username.hasMatch(username) ? username : null,
    category: _orNull(_str(p['category'], 100)),
    about: _str(p['about'], 5000),
    followers: _count(p['followers']),
  );
}

/// Pages revérifiées (jamais de jeton) ; null si la forme est inattendue.
List<FacebookPage>? parseFacebookPages(Object? v) {
  final results = _row(v)['results'];
  if (results is! List) return null;
  return [for (final r in results.take(50)) ?_pageOf(r)];
}

/// Lecture d'une Page revérifiée ; null si sa forme est inattendue.
FacebookRead? parseFacebookRead(Object? v) {
  final r = _row(v);
  final page = _pageOf(r['profile']);
  final complete = r['complete'];
  final insights = r['insights'];
  final posts = r['posts'];
  final fetchedAt = _str(r['fetchedAt'], 40);
  if (page == null || complete is! bool || insights is! bool || posts is! List || !_isDate(fetchedAt)) return null;
  final p = _row(r['profile']);
  final url = _str(p['url'], 200);
  return FacebookRead(
    page: page,
    url: _facebookUrl.hasMatch(url) ? url : 'https://www.facebook.com/${page.id}',
    website: _orNull(_str(p['website'], 300)),
    coverPresent: _bool(p['coverPresent']),
    picturePresent: _bool(p['picturePresent']),
    posts: [
      for (final item in posts.take(250))
        if (_row(item) case final x
            when x['id'] is String && _postId.hasMatch(x['id']! as String) && _isDate(_str(x['publishedAt'], 40)))
          FacebookPost(
            id: x['id']! as String,
            publishedAt: _str(x['publishedAt'], 40),
            message: _str(x['message'], 5000),
            format: FacebookFormat.values.where((f) => f.name == x['format']).firstOrNull,
            reactions: _count(x['reactions']),
            comments: _count(x['comments']),
            shares: _count(x['shares']),
            viewers: insights ? _count(x['viewers']) : null,
          ),
    ],
    complete: complete,
    insights: insights,
    fetchedAt: fetchedAt,
  );
}

const _kinds = {
  'invalid': SocialSearchErrorKind.invalid,
  'not_found': SocialSearchErrorKind.notFound,
  'quota': SocialSearchErrorKind.quota,
  'unavailable': SocialSearchErrorKind.unavailable,
  'upstream': SocialSearchErrorKind.upstream,
  'expired': SocialSearchErrorKind.expired,
  'forbidden': SocialSearchErrorKind.forbidden,
  'pending': SocialSearchErrorKind.pending,
};

/// Erreur du client des fonctions → motif expliqué (parité Web).
SocialSearchError socialSearchErrorOf(Object error) {
  if (error is sb.FunctionsFetchException) return const SocialSearchError(SocialSearchErrorKind.network);
  if (error is sb.FunctionsRelayException) return const SocialSearchError(SocialSearchErrorKind.upstream);
  if (error is sb.FunctionException) {
    // Motif du serveur d'abord : « expired » (401) concerne la connexion Facebook, pas la session.
    final kind = _kinds[_row(error.details)['error']];
    if (kind != null) return SocialSearchError(kind);
    if (error.status == 401) return const SocialSearchError(SocialSearchErrorKind.auth);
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

  @override
  late final FacebookRepository facebook = _SupabaseFacebook(_call);

  Future<Object?> _call(Map<String, Object?> body) async {
    try {
      return await _invoke(body);
    } on Object catch (e) {
      throw socialSearchErrorOf(e);
    }
  }

  @override
  Future<List<SocialChannel>> search(Platform platform, String query) async {
    if (platform != Platform.youtube) throw const SocialSearchError(SocialSearchErrorKind.unavailable);
    final results = parseSocialResults(await _call({'action': 'search', 'platform': platform.label, 'query': query}));
    if (results == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return results;
  }

  @override
  Future<SocialRead> read(Platform platform, String id, String since, String until) async {
    if (platform != Platform.youtube) throw const SocialSearchError(SocialSearchErrorKind.unavailable);
    final read = parseSocialRead(
      await _call({'action': 'read', 'platform': platform.label, 'id': id, 'since': since, 'until': until}),
    );
    if (read == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return read;
  }
}

class _SupabaseFacebook implements FacebookRepository {
  _SupabaseFacebook(this._call);

  final Future<Object?> Function(Map<String, Object?> body) _call;

  @override
  Future<FacebookLogin> connect(String? origin) async {
    final r = _row(await _call({'action': 'connect', 'platform': 'Facebook', 'origin': ?origin}));
    final url = _str(r['url'], 2000);
    final connection = r['connection'];
    if (!_facebookUrl.hasMatch(url) || connection is! String || !_connection.hasMatch(connection)) {
      throw const SocialSearchError(SocialSearchErrorKind.upstream);
    }
    return (url: url, connection: connection);
  }

  @override
  Future<List<FacebookPage>> pages(String connection) async {
    final pages = parseFacebookPages(
      await _call({'action': 'pages', 'platform': 'Facebook', 'connection': connection}),
    );
    if (pages == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return pages;
  }

  @override
  Future<void> disconnect(String connection) =>
      _call({'action': 'disconnect', 'platform': 'Facebook', 'connection': connection});

  @override
  Future<List<FacebookPage>> search(String query) async {
    final pages = parseFacebookPages(await _call({'action': 'search', 'platform': 'Facebook', 'query': query}));
    if (pages == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return pages;
  }

  @override
  Future<FacebookRead> read(String id, String since, String until, String? connection) async {
    final read = parseFacebookRead(
      await _call({
        'action': 'read',
        'platform': 'Facebook',
        'id': id,
        'since': since,
        'until': until,
        'connection': ?connection,
      }),
    );
    if (read == null) throw const SocialSearchError(SocialSearchErrorKind.upstream);
    return read;
  }
}
