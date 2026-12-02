/// Décalages horaires des fuseaux proposés (data/geo.dart). Dart n'embarque pas la base des fuseaux : les
/// fuseaux africains de la liste n'ont pas d'heure d'été ; l'Europe et le Canada suivent leurs règles légales
/// (fin mars → fin octobre ; deuxième dimanche de mars → premier dimanche de novembre).
library;

enum _Dst { none, eu, na }

const _zones = <String, (int, _Dst)>{
  'Africa/Abidjan': (0, _Dst.none),
  'Africa/Bamako': (0, _Dst.none),
  'Africa/Brazzaville': (60, _Dst.none),
  'Africa/Conakry': (0, _Dst.none),
  'Africa/Dakar': (0, _Dst.none),
  'Africa/Douala': (60, _Dst.none),
  'Africa/Kinshasa': (60, _Dst.none),
  'Africa/Libreville': (60, _Dst.none),
  'Africa/Lome': (0, _Dst.none),
  'Africa/Ndjamena': (60, _Dst.none),
  'Africa/Niamey': (60, _Dst.none),
  'Africa/Nouakchott': (0, _Dst.none),
  'Africa/Ouagadougou': (0, _Dst.none),
  'Africa/Porto-Novo': (60, _Dst.none),
  'America/Toronto': (-300, _Dst.na),
  'Europe/Brussels': (60, _Dst.eu),
  'Europe/Paris': (60, _Dst.eu),
  'Europe/Zurich': (60, _Dst.eu),
};

bool isKnownZone(String zone) => _zones.containsKey(zone);

/// Dernier dimanche du mois (jour du mois).
int _lastSunday(int year, int month) {
  final last = DateTime.utc(year, month + 1, 0);
  return last.day - (last.weekday % 7);
}

/// N-ième dimanche du mois (jour du mois).
int _nthSunday(int year, int month, int n) {
  final first = DateTime.utc(year, month, 1);
  final firstSunday = 1 + (7 - first.weekday % 7) % 7;
  return firstSunday + 7 * (n - 1);
}

/// Décalage (minutes) d'un fuseau à un instant UTC. Fuseau inconnu : 0 (UTC).
int offsetMinutesAt(String zone, int utcMs) {
  final z = _zones[zone];
  if (z == null) return 0;
  final (standard, dst) = z;
  final t = DateTime.fromMillisecondsSinceEpoch(utcMs, isUtc: true);
  final y = t.year;
  switch (dst) {
    case _Dst.none:
      return standard;
    case _Dst.eu:
      final start = DateTime.utc(y, 3, _lastSunday(y, 3), 1);
      final end = DateTime.utc(y, 10, _lastSunday(y, 10), 1);
      return !t.isBefore(start) && t.isBefore(end) ? standard + 60 : standard;
    case _Dst.na:
      final start = DateTime.utc(y, 3, _nthSunday(y, 3, 2), 2).subtract(Duration(minutes: standard));
      final end = DateTime.utc(y, 11, _nthSunday(y, 11, 1), 2).subtract(Duration(minutes: standard + 60));
      return !t.isBefore(start) && t.isBefore(end) ? standard + 60 : standard;
  }
}

/// Heure locale « AAAA-MM-JJ » + « HH:MM » (12:00 si vide) dans un fuseau → instant UTC (ms) ; null si invalide.
int? zonedToUtcMs(String date, String time, String zone) {
  final d = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(date);
  final t = RegExp(r'^(\d{2}):(\d{2})$').firstMatch(time.isEmpty ? '12:00' : time);
  if (d == null || t == null) return null;
  final y = int.parse(d[1]!), mo = int.parse(d[2]!), da = int.parse(d[3]!);
  final h = int.parse(t[1]!), mi = int.parse(t[2]!);
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) return null;
  final naive = DateTime.utc(y, mo, da, h, mi);
  if (naive.month != mo || naive.day != da) return null;
  final n = naive.millisecondsSinceEpoch;
  var utc = n - offsetMinutesAt(zone, n) * 60000;
  utc = n - offsetMinutesAt(zone, utc) * 60000;
  return utc;
}

String _iso(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// Date du jour dans un fuseau, au format AAAA-MM-JJ.
String todayIn(String zone, [int? nowMs]) {
  final now = nowMs ?? DateTime.now().millisecondsSinceEpoch;
  return _iso(DateTime.fromMillisecondsSinceEpoch(now + offsetMinutesAt(zone, now) * 60000, isUtc: true));
}

/// Ajoute des jours à une date AAAA-MM-JJ (calendrier civil).
String addDays(String date, int days) {
  final p = date.split('-').map(int.parse).toList();
  return _iso(DateTime.utc(p[0], p[1], p[2] + days));
}

/// Instant UTC (ms) → date « AAAA-MM-JJ » et heure « HH:MM » locales dans un fuseau (parité TypeScript).
({String date, String time}) zonedFromUtcMs(int utcMs, String zone) {
  final local = DateTime.fromMillisecondsSinceEpoch(utcMs + offsetMinutesAt(zone, utcMs) * 60000, isUtc: true);
  return (
    date: _iso(local),
    time: '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}',
  );
}
