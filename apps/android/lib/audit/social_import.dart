import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../data/social.dart';
import '../data/social_search.dart';
import 'draft.dart';
import 'time.dart';

/// Ce qui a été versé dans la saisie, pour l'annoncer à la personne.
typedef SocialImportSummary = ({
  Platform platform,
  String name,
  int postsInPeriod,

  /// Vues uniques mesurées par Meta versées à la place de la portée.
  bool viewers,
  bool complete,
  bool subscribersHidden,
  bool subscribersOutdated,
});

/// Données publiques lues par l'API officielle (ADR-0048) versées dans la saisie : profil (nom, description, bannière),
/// abonnés (seulement si la période va jusqu'à la lecture), vidéos de la période (date locale de l'espace). Source
/// « API » (fiabilité 1) ; une valeur masquée ou absente reste vide (N/D), jamais 0. Parité TypeScript.
SocialImportSummary applySocialRead(AuditDraft d, SocialRead read, String timezone) {
  final p = read.profile;
  final day = read.fetchedAt.substring(0, 10);
  final via = 'par l’API officielle YouTube le $day (chaîne « ${p.name} »${p.handle == null ? '' : ', ${p.handle}'})';
  final outdated = d.periodEnd.compareTo(addDays(day, -1)) < 0;

  d
    ..platform = Platform.youtube
    ..accountId = null
    ..profileEnabled = true
    ..profileSource = sc.EvidenceSource.api
    ..profileImportLabel = 'profil lu $via';
  for (final f in profileTextFields) {
    d.profileText[f]!
      ..value = ''
      ..absent = false;
  }
  for (final f in profileFlags) {
    d.profileFlagValues[f] = TriState.unknown;
  }
  d.profileText['name']!.value = p.name;
  final bio = p.description.trim();
  if (bio.isEmpty) {
    d.profileText['bio']!.absent = true;
  } else {
    d.profileText['bio']!.value = bio;
  }
  d.profileFlagValues['coverPresent'] = switch (read.bannerPresent) {
    true => TriState.yes,
    false => TriState.no,
    null => TriState.unknown,
  };

  d
    ..followersStart = ''
    ..followersEnd = ''
    ..accountReach = ''
    ..interactions = '';
  if (p.subscribers == null || outdated) {
    d
      ..accountEnabled = false
      ..accountSource = sc.EvidenceSource.manualEntry
      ..accountImportLabel = null;
  } else {
    d
      ..accountEnabled = true
      ..accountSource = sc.EvidenceSource.api
      ..followersEnd = '${p.subscribers}'
      ..accountImportLabel = 'abonnés lus $via';
  }

  final items = <PostDraft>[];
  for (final v in read.videos) {
    final local = zonedFromUtcMs(DateTime.parse(v.publishedAt).millisecondsSinceEpoch, timezone);
    if (local.date.compareTo(d.periodStart) < 0 || local.date.compareTo(d.periodEnd) > 0) continue;
    items.add(
      PostDraft('yt-${v.id}')
        ..date = local.date
        ..time = local.time
        ..format = an.PostFormat.video
        ..caption = [v.title, v.description].where((t) => t.trim().isNotEmpty).join('\n\n')
        ..reactions = v.likes == null ? '' : '${v.likes}'
        ..comments = v.comments == null ? '' : '${v.comments}',
    );
  }
  items.sort((a, b) => '${a.date} ${a.time}'.compareTo('${b.date} ${b.time}'));
  d.posts
    ..clear()
    ..addAll(items);
  d
    ..postsEnabled = items.isNotEmpty
    ..postsSource = sc.EvidenceSource.api
    ..postsComplete = read.complete
    ..postsImportLabel = 'vidéos lues $via';

  return (
    platform: Platform.youtube,
    name: p.name,
    postsInPeriod: items.length,
    viewers: false,
    complete: read.complete,
    subscribersHidden: p.subscribers == null,
    subscribersOutdated: p.subscribers != null && outdated,
  );
}

const _facebookFormats = {
  FacebookFormat.text: an.PostFormat.text,
  FacebookFormat.photo: an.PostFormat.image,
  FacebookFormat.video: an.PostFormat.video,
  FacebookFormat.carousel: an.PostFormat.carousel,
  FacebookFormat.link: an.PostFormat.link,
};

String _n(int? v) => v == null ? '' : '$v';

TriState _tri(bool? v) => switch (v) {
  true => TriState.yes,
  false => TriState.no,
  null => TriState.unknown,
};

/// Page Facebook lue par l'API officielle (ADR-0056) versée dans la saisie : profil (nom, à propos, catégorie, site,
/// photo, couverture), abonnés (seulement si la période va jusqu'à la lecture), publications de la période avec
/// réactions, commentaires, partages et, Page connectée seulement, vues uniques (à la place de la portée). Valeur
/// absente : vide (N/D), jamais 0. Parité TypeScript.
SocialImportSummary applyFacebookRead(AuditDraft d, FacebookRead read, String timezone) {
  final p = read.page;
  final day = read.fetchedAt.substring(0, 10);
  final how = read.insights ? 'Page connectée' : 'données publiques';
  final via =
      'par l’API officielle de Facebook le $day (Page « ${p.name} »${p.username == null ? '' : ', @${p.username}'}, '
      '$how)';
  final outdated = d.periodEnd.compareTo(addDays(day, -1)) < 0;

  d
    ..platform = Platform.facebook
    ..accountId = null
    ..profileEnabled = true
    ..profileSource = sc.EvidenceSource.api
    ..profileImportLabel = 'profil lu $via';
  for (final f in profileTextFields) {
    d.profileText[f]!
      ..value = ''
      ..absent = false;
  }
  for (final f in profileFlags) {
    d.profileFlagValues[f] = TriState.unknown;
  }
  d.profileText['name']!.value = p.name;
  final bio = p.about.trim();
  if (bio.isEmpty) {
    d.profileText['bio']!.absent = true;
  } else {
    d.profileText['bio']!.value = bio;
  }
  if (p.category != null) d.profileText['category']!.value = p.category!;
  if (read.website != null) d.profileText['links']!.value = read.website!;
  d.profileFlagValues['coverPresent'] = _tri(read.coverPresent);
  d.profileFlagValues['photoPresent'] = _tri(read.picturePresent);

  d
    ..followersStart = ''
    ..followersEnd = ''
    ..accountReach = ''
    ..interactions = '';
  if (p.followers == null || outdated) {
    d
      ..accountEnabled = false
      ..accountSource = sc.EvidenceSource.manualEntry
      ..accountImportLabel = null;
  } else {
    d
      ..accountEnabled = true
      ..accountSource = sc.EvidenceSource.api
      ..followersEnd = '${p.followers}'
      ..accountImportLabel = 'abonnés lus $via';
  }

  final items = <PostDraft>[];
  for (final post in read.posts) {
    final local = zonedFromUtcMs(DateTime.parse(post.publishedAt).millisecondsSinceEpoch, timezone);
    if (local.date.compareTo(d.periodStart) < 0 || local.date.compareTo(d.periodEnd) > 0) continue;
    items.add(
      PostDraft('fb-${post.id}')
        ..date = local.date
        ..time = local.time
        ..format = post.format == null ? an.PostFormat.other : _facebookFormats[post.format]!
        ..caption = post.message
        ..reactions = _n(post.reactions)
        ..comments = _n(post.comments)
        ..shares = _n(post.shares)
        // Vues uniques : Page connectée seulement (statistique de la Page).
        ..reach = read.insights ? _n(post.viewers) : '',
    );
  }
  items.sort((a, b) => '${a.date} ${a.time}'.compareTo('${b.date} ${b.time}'));
  d.posts
    ..clear()
    ..addAll(items);
  d
    ..postsEnabled = items.isNotEmpty
    ..postsSource = sc.EvidenceSource.api
    ..postsComplete = read.complete
    ..postsImportLabel = read.insights ? 'publications et vues uniques (Meta) lues $via' : 'publications lues $via';

  return (
    platform: Platform.facebook,
    name: p.name,
    postsInPeriod: items.length,
    viewers: read.insights && items.any((i) => i.reach.isNotEmpty),
    complete: read.complete,
    subscribersHidden: p.followers == null,
    subscribersOutdated: p.followers != null && outdated,
  );
}
