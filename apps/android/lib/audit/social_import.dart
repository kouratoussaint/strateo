import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../data/social.dart';
import '../data/social_search.dart';
import 'draft.dart';
import 'time.dart';

/// Ce qui a été versé dans la saisie, pour l'annoncer à la personne.
typedef SocialImportSummary = ({
  String name,
  int videosInPeriod,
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
    name: p.name,
    videosInPeriod: items.length,
    complete: read.complete,
    subscribersHidden: p.subscribers == null,
    subscribersOutdated: p.subscribers != null && outdated,
  );
}
