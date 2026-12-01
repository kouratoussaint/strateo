import 'types.dart';

/// Calendrier en arithmétique entière pure (algorithme « days_from_civil » de H. Hinnant),
/// identique à packages/analytics-engine/ts/src/dates.ts.
const int dayMs = 86400000;
const int minYear = 1970;
const int maxYear = 9999;
final RegExp _dateRe = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// Division entière arrondie vers −∞ (b > 0). En Dart, `%` est déjà positif pour b > 0.
int floorDiv(int a, int b) => (a - a % b) ~/ b;

bool isLeapYear(int y) => (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;

int daysInMonth(int y, int m) {
  if (m == 2) return isLeapYear(y) ? 29 : 28;
  return m == 4 || m == 6 || m == 9 || m == 11 ? 30 : 31;
}

/// Nombre de jours depuis le 1970-01-01.
int daysFromCivil(int year, int month, int day) {
  final y = month <= 2 ? year - 1 : year;
  final era = floorDiv(y, 400);
  final yoe = y - era * 400;
  final mp = month > 2 ? month - 3 : month + 9;
  final doy = floorDiv(153 * mp + 2, 5) + day - 1;
  final doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy;
  return era * 146097 + doe - 719468;
}

/// Jour (depuis 1970-01-01) d'une date AAAA-MM-JJ ; lève une erreur si la date est invalide.
int parseDay(String value) {
  final m = _dateRe.firstMatch(value);
  if (m == null) throw AnalyticsInputError('date invalide : $value');
  final y = int.parse(m.group(1)!);
  final mo = int.parse(m.group(2)!);
  final d = int.parse(m.group(3)!);
  if (y < minYear || y > maxYear || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) {
    throw AnalyticsInputError('date invalide : $value');
  }
  return daysFromCivil(y, mo, d);
}

class ResolvedPeriod {
  const ResolvedPeriod(this.startDay, this.endDay) : days = endDay - startDay + 1;
  final int startDay;
  final int endDay;
  final int days;
}

/// Période inclusive ; lève une erreur si fin < début.
ResolvedPeriod resolvePeriod(Period period) {
  final s = parseDay(period.start);
  final e = parseDay(period.end);
  if (e < s) throw AnalyticsInputError('période invalide : ${period.start} > ${period.end}');
  return ResolvedPeriod(s, e);
}

int periodDays(Period period) => resolvePeriod(period).days;

void checkOffset(int offsetMinutes) {
  if (offsetMinutes < -720 || offsetMinutes > 840) {
    throw AnalyticsInputError('décalage horaire invalide : $offsetMinutes');
  }
}

/// Jour local (depuis 1970-01-01) d'un horodatage UTC en millisecondes.
int localDay(int ms, int offsetMinutes) => floorDiv(ms + offsetMinutes * 60000, dayMs);

/// Heure locale 0–23.
int localHour(int ms, int offsetMinutes) {
  final local = ms + offsetMinutes * 60000;
  return floorDiv(local - floorDiv(local, dayMs) * dayMs, 3600000);
}

/// Jour de la semaine ISO : lundi = 0 … dimanche = 6 (le 1970-01-01 était un jeudi).
int weekdayIndex(int day) => ((day % 7) + 7 + 3) % 7;
