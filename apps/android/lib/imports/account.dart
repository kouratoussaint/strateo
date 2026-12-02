import '../audit/numbers.dart';
import '../audit/time.dart';
import 'posts.dart';
import 'table.dart';

/// Statistiques du compte tirées d'un export quotidien (CSV ou XLSX) : abonnés au début et à la fin de la période
/// (total du jour), interactions de la période (somme des jours). Rien n'est estimé : une valeur qui ne peut pas être
/// établie exactement reste vide (N/D), avec sa raison. La portée n'est jamais importée (comptes uniques par jour, qui
/// ne s'additionnent pas). Parité Web (apps/web/src/imports/account.ts).
const accountFields = ['date', 'followers', 'interactions'];

const accountFieldLabels = {
  'date': 'Date',
  'followers': 'Abonnés (total du jour)',
  'interactions': 'Interactions du jour',
};

const _synonyms = {
  'date': ['date', 'jour', 'day'],
  'followers': [
    'abonnes',
    'nombre d abonnes',
    'total abonnes',
    'abonnes au total',
    'followers',
    'total followers',
    'lifetime followers',
    'fans',
    'page followers',
  ],
  'interactions': [
    'interactions',
    'interactions totales',
    'total interactions',
    'engagement',
    'engagements',
    'interactions avec le contenu',
    'content interactions',
  ],
};

/// Correspondance proposée : intitulé identique d'abord, puis intitulé qui commence par un synonyme.
Mapping guessAccountMapping(List<String> headers) {
  final norm = [for (final h in headers) normalizeHeader(h)];
  final used = <int>{};
  final result = <String, int?>{for (final f in accountFields) f: null};
  for (final prefix in [false, true]) {
    for (final field in accountFields) {
      if (result[field] != null) continue;
      for (var i = 0; i < norm.length; i++) {
        if (used.contains(i)) continue;
        final h = norm[i];
        if (_synonyms[field]!.any((s) => h == s || (prefix && h.startsWith('$s ')))) {
          result[field] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return result;
}

class AccountRowIssue {
  const AccountRowIssue(this.row, this.field, this.value);
  final int row;
  final String field;
  final String value;
}

/// Valeur établie (avec son fondement), ou raison de son absence (N/D).
class Derived {
  const Derived.value(int this.value, String this.basis) : reason = null;
  const Derived.missing(String this.reason) : value = null, basis = null;

  final int? value;
  final String? basis;
  final String? reason;
}

class AccountImport {
  const AccountImport({
    required this.followersStart,
    required this.followersEnd,
    required this.interactions,
    required this.daysCovered,
    required this.periodDays,
    required this.issues,
    required this.withoutDate,
    required this.duplicates,
  });

  final Derived followersStart;
  final Derived followersEnd;
  final Derived interactions;
  final int daysCovered;
  final int periodDays;
  final List<AccountRowIssue> issues;
  final int withoutDate;
  final int duplicates;
}

String _frDate(String iso) => '${iso.substring(8, 10)}/${iso.substring(5, 7)}/${iso.substring(0, 4)}';

/// Nombre entier positif d'un compte (absent : `missing`, illisible : null).
int? _count(String raw) {
  final n = parseFrenchNumber(raw);
  return n == null || n.isNaN || n != n.truncateToDouble() || n < 0 ? null : n.toInt();
}

AccountImport rowsToAccountStats(
  ImportedTable table,
  Mapping mapping, {
  required DateOrder order,
  required String periodStart,
  required String periodEnd,
}) {
  final days = <String, Map<String, int?>>{};
  final duplicated = <String>{};
  final issues = <AccountRowIssue>[];
  var withoutDate = 0;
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
      if (rawDate.isNotEmpty) issues.add(AccountRowIssue(line, 'date', rawDate));
      continue;
    }
    if (days.containsKey(parsed.date)) {
      duplicated.add(parsed.date);
      continue;
    }
    final day = <String, int?>{};
    for (final f in ['followers', 'interactions']) {
      if (mapping[f] == null) continue;
      final raw = cell(row, f);
      if (raw.isEmpty) continue;
      final v = _count(raw);
      if (v == null) issues.add(AccountRowIssue(line, f, raw));
      day[f] = v;
    }
    days[parsed.date] = day;
  }
  // Une date en double rend ses valeurs incertaines : elle est écartée.
  for (final d in duplicated) {
    days[d] = {'followers': null, 'interactions': null};
  }

  final periodDays = <String>[];
  for (var d = periodStart; d.compareTo(periodEnd) <= 0 && periodDays.length <= 400; d = addDays(d, 1)) {
    periodDays.add(d);
  }
  int? followersOn(String date) => days[date]?['followers'];

  final Derived followersStart;
  final before = addDays(periodStart, -1);
  if (mapping['followers'] == null) {
    followersStart = const Derived.missing('colonne des abonnés non choisie');
  } else if (followersOn(before) case final int v) {
    followersStart = Derived.value(v, 'total du ${_frDate(before)}, veille du début');
  } else if (followersOn(periodStart) case final int v) {
    followersStart = Derived.value(v, 'total du ${_frDate(periodStart)}, premier jour');
  } else {
    followersStart = Derived.missing('aucun total lisible au ${_frDate(periodStart)} ni la veille');
  }

  final Derived followersEnd;
  if (mapping['followers'] == null) {
    followersEnd = const Derived.missing('colonne des abonnés non choisie');
  } else if (followersOn(periodEnd) case final int v) {
    followersEnd = Derived.value(v, 'total du ${_frDate(periodEnd)}, dernier jour');
  } else {
    followersEnd = Derived.missing('aucun total lisible au ${_frDate(periodEnd)}');
  }

  final covered = periodDays.where(days.containsKey).length;
  final Derived interactions;
  if (mapping['interactions'] == null) {
    interactions = const Derived.missing('colonne des interactions non choisie');
  } else {
    final values = [for (final d in periodDays) days[d]?['interactions']];
    final missing = values.where((v) => v == null).length;
    interactions = missing > 0
        ? Derived.missing('$missing jour(s) de la période sans valeur lisible : total non calculé')
        : Derived.value(values.fold(0, (a, b) => a + b!), 'somme des ${periodDays.length} jours de la période');
  }

  return AccountImport(
    followersStart: followersStart,
    followersEnd: followersEnd,
    interactions: interactions,
    daysCovered: covered,
    periodDays: periodDays.length,
    issues: issues,
    withoutDate: withoutDate,
    duplicates: duplicated.length,
  );
}
