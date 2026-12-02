import 'dart:typed_data';

import 'package:crypto/crypto.dart' as crypto;
import 'package:strateo_analytics_engine/strateo_analytics_engine.dart' as an;

import '../audit/draft.dart';
import '../audit/numbers.dart';
import 'table.dart';

/// Champs d'une publication qu'une colonne peut alimenter (parité Web, ADR-0026).
const postFields = ['date', 'time', 'format', 'caption', 'reactions', 'comments', 'shares', 'saves', 'reach'];

const postFieldLabels = {
  'date': 'Date de publication',
  'time': 'Heure (si colonne séparée)',
  'format': 'Format',
  'caption': 'Légende',
  'reactions': 'Réactions',
  'comments': 'Commentaires',
  'shares': 'Partages',
  'saves': 'Enregistrements',
  'reach': 'Portée',
};

/// Correspondance champ → index de colonne (null : non importé).
typedef Mapping = Map<String, int?>;

const _accents = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ';
const _plain = 'aaaaaaceeeeiiiinooooouuuuyyoa';

String normalizeHeader(String s) {
  final lower = s.toLowerCase();
  final b = StringBuffer();
  for (final ch in lower.split('')) {
    final i = _accents.indexOf(ch);
    b.write(i >= 0 ? _plain[i] : ch);
  }
  return b.toString().replaceAll(RegExp('[^a-z0-9]+'), ' ').trim();
}

const _synonyms = {
  'date': [
    'date',
    'date de publication',
    'heure de publication',
    'publie le',
    'publication date',
    'publish time',
    'published',
    'date published',
    'created',
    'posted',
    'date de creation',
  ],
  'time': ['heure', 'time', 'hour'],
  'format': ['format', 'type', 'type de publication', 'post type', 'media type', 'type de contenu', 'content type'],
  'caption': ['legende', 'description', 'texte', 'message', 'caption', 'titre', 'title', 'post text', 'contenu'],
  'reactions': ['reactions', 'mentions j aime', 'j aime', 'likes', 'like', 'reactions mentions j aime'],
  'comments': ['commentaires', 'comments', 'comment'],
  'shares': ['partages', 'shares', 'share', 'reposts', 'retweets'],
  'saves': ['enregistrements', 'saves', 'saved', 'sauvegardes'],
  'reach': ['portee', 'couverture', 'reach', 'comptes touches', 'accounts reached', 'personnes touchees'],
};

/// Correspondance proposée : intitulé identique d'abord, puis intitulé qui commence par un synonyme.
Mapping guessMapping(List<String> headers) {
  final norm = headers.map(normalizeHeader).toList();
  final used = <int>{};
  final result = <String, int?>{for (final f in postFields) f: null};
  for (final exact in [true, false]) {
    for (final field in postFields) {
      if (result[field] != null) continue;
      for (var i = 0; i < norm.length; i++) {
        if (used.contains(i)) continue;
        final h = norm[i];
        if (_synonyms[field]!.any((s) => exact ? h == s : (h == s || h.startsWith('$s ')))) {
          result[field] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return result;
}

enum DateOrder { dmy, mdy }

/// Ordre jour/mois déduit des valeurs (une partie > 12 tranche) ; par défaut jour/mois.
DateOrder guessDateOrder(Iterable<String> values) {
  final re = RegExp(r'^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}');
  for (final v in values) {
    final m = re.firstMatch(v.trim());
    if (m == null) continue;
    if (int.parse(m.group(1)!) > 12) return DateOrder.dmy;
    if (int.parse(m.group(2)!) > 12) return DateOrder.mdy;
  }
  return DateOrder.dmy;
}

String _two(int n) => n.toString().padLeft(2, '0');

bool _validDate(int y, int mo, int d) {
  final t = DateTime.utc(y, mo, d);
  return t.year == y && t.month == mo && t.day == d;
}

/// Date et heure lues (mêmes formats que le Web) ; null si illisible.
({String date, String time})? parseDateTime(String value, DateOrder order) {
  final v = value.trim();
  int y;
  int mo;
  int d;
  String rest;
  final iso = RegExp(r'^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$').firstMatch(v);
  if (iso != null) {
    y = int.parse(iso.group(1)!);
    mo = int.parse(iso.group(2)!);
    d = int.parse(iso.group(3)!);
    rest = iso.group(4)!;
  } else {
    final m = RegExp(r'^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(.*)$').firstMatch(v);
    if (m == null) return null;
    final a = int.parse(m.group(1)!);
    final b = int.parse(m.group(2)!);
    (d, mo) = order == DateOrder.dmy ? (a, b) : (b, a);
    y = int.parse(m.group(3)!);
    rest = m.group(4)!;
  }
  if (mo < 1 || mo > 12 || d < 1 || !_validDate(y, mo, d)) return null;
  var time = '';
  final t = RegExp(
    r'^(?:[T ,]+|\s+à\s+)(\d{1,2})[:h](\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?',
    caseSensitive: false,
  ).firstMatch(rest);
  if (t != null) {
    var h = int.parse(t.group(1)!);
    final min = int.parse(t.group(2)!);
    final ap = t.group(3)?.toLowerCase();
    if (ap == 'pm' && h < 12) h += 12;
    if (ap == 'am' && h == 12) h = 0;
    if (h > 23 || min > 59) return null;
    time = '${_two(h)}:${_two(min)}';
  } else if (rest.trim().isNotEmpty && !RegExp(r'^[TZ\s]*$').hasMatch(rest)) {
    return null;
  }
  return (date: '$y-${_two(mo)}-${_two(d)}', time: time);
}

/// Heure seule « 14:05 », « 14h05 », « 2:05 PM » ; null si illisible.
String? parseTime(String value) {
  final t = RegExp(r'^(\d{1,2})[:h](\d{2})(?::\d{2})?\s*(am|pm)?$', caseSensitive: false).firstMatch(value.trim());
  if (t == null) return null;
  var h = int.parse(t.group(1)!);
  final ap = t.group(3)?.toLowerCase();
  if (ap == 'pm' && h < 12) h += 12;
  if (ap == 'am' && h == 12) h = 0;
  final min = int.parse(t.group(2)!);
  return h > 23 || min > 59 ? null : '${_two(h)}:${_two(min)}';
}

const _formatSynonyms = [
  (an.PostFormat.carousel, ['carrousel', 'carousel', 'album', 'diaporama']),
  (an.PostFormat.reel, ['reel', 'reels', 'short', 'shorts', 'video courte', 'clip']),
  (an.PostFormat.story, ['story', 'stories', 'statut']),
  (an.PostFormat.video, ['video', 'live', 'direct']),
  (an.PostFormat.image, ['image', 'photo', 'picture', 'img']),
  (an.PostFormat.link, ['lien', 'link', 'article']),
  (an.PostFormat.text, ['texte', 'text', 'statut texte', 'status']),
];

/// Format reconnu, sinon « Autre » (jamais un format deviné au hasard).
an.PostFormat parseFormat(String value) {
  final v = normalizeHeader(value);
  for (final f in an.PostFormat.values) {
    if (f.wire == v) return f;
  }
  for (final (format, words) in _formatSynonyms) {
    if (words.any((w) => v == w || v.startsWith('$w ') || v.endsWith(' $w'))) return format;
  }
  return an.PostFormat.other;
}

class RowIssue {
  const RowIssue(this.row, this.field, this.value);
  final int row;
  final String field;
  final String value;
}

class PostsImport {
  const PostsImport({
    required this.posts,
    required this.issues,
    required this.withoutDate,
    required this.outsidePeriod,
  });
  final List<PostDraft> posts;

  /// Valeurs illisibles : laissées vides (N/D), jamais 0. Numéro de ligne du fichier (en-tête = 1).
  final List<RowIssue> issues;
  final int withoutDate;
  final int outsidePeriod;
}

const _metrics = ['reactions', 'comments', 'shares', 'saves', 'reach'];

/// Publications construites à partir du tableau et de la correspondance (mêmes règles que le Web).
PostsImport rowsToPosts(
  ImportedTable table,
  Mapping mapping, {
  required DateOrder order,
  required String periodStart,
  required String periodEnd,
  required String keyPrefix,
}) {
  final posts = <PostDraft>[];
  final issues = <RowIssue>[];
  var withoutDate = 0;
  var outsidePeriod = 0;
  String cell(List<String> row, String f) {
    final i = mapping[f];
    return i == null || i >= row.length ? '' : row[i].trim();
  }

  for (var i = 0; i < table.rows.length; i++) {
    final row = table.rows[i];
    final line = i + 2;
    final rawDate = cell(row, 'date');
    final parsed = rawDate.isEmpty ? null : parseDateTime(rawDate, order);
    if (parsed == null) {
      withoutDate++;
      if (rawDate.isNotEmpty) issues.add(RowIssue(line, 'date', rawDate));
      continue;
    }
    if (parsed.date.compareTo(periodStart) < 0 || parsed.date.compareTo(periodEnd) > 0) {
      outsidePeriod++;
      continue;
    }
    var time = parsed.time;
    final rawTime = cell(row, 'time');
    if (rawTime.isNotEmpty) {
      final t = parseTime(rawTime);
      if (t != null) {
        time = t;
      } else {
        issues.add(RowIssue(line, 'time', rawTime));
      }
    }
    final p = PostDraft('$keyPrefix-$line')
      ..date = parsed.date
      ..time = time
      ..format = mapping['format'] == null ? an.PostFormat.other : parseFormat(cell(row, 'format'));
    final caption = cell(row, 'caption');
    p.caption = caption.length > 2200 ? caption.substring(0, 2200) : caption;
    for (final f in _metrics) {
      final raw = cell(row, f);
      var value = '';
      if (raw.isNotEmpty) {
        // Des comptes : entiers positifs seulement ; « 1,234 » ou « 12,5 » restent N/D plutôt que mal lus.
        final n = parseFrenchNumber(raw);
        if (n == null || n.isNaN || n != n.truncateToDouble() || n < 0) {
          issues.add(RowIssue(line, f, raw));
        } else {
          value = n.toInt().toString();
        }
      }
      switch (f) {
        case 'reactions':
          p.reactions = value;
        case 'comments':
          p.comments = value;
        case 'shares':
          p.shares = value;
        case 'saves':
          p.saves = value;
        case 'reach':
          p.reach = value;
      }
    }
    posts.add(p);
  }
  return PostsImport(posts: posts, issues: issues, withoutDate: withoutDate, outsidePeriod: outsidePeriod);
}

/// Empreinte SHA-256 (hexadécimal) du fichier, pour la traçabilité sans conserver le fichier.
String sha256Hex(Uint8List bytes) => crypto.sha256.convert(bytes).toString();
