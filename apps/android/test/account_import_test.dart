import 'package:flutter_test/flutter_test.dart';
import 'package:strateo_app/audit/draft.dart';
import 'package:strateo_app/data/social.dart';
import 'package:strateo_app/imports/account.dart';
import 'package:strateo_app/imports/csv.dart';
import 'package:strateo_app/imports/posts.dart';
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

/// Série quotidienne (mêmes cas que le Web) : une ligne par jour, abonnés croissants, 10 interactions par jour.
String series(String from, String to, [List<String>? Function(String date, List<String> row)? edit]) {
  final lines = ['Date;Abonnés;Interactions;Portée'];
  var followers = 1000;
  for (
    var t = DateTime.parse('${from}T00:00:00Z');
    !t.isAfter(DateTime.parse('${to}T00:00:00Z'));
    t = t.add(const Duration(days: 1))
  ) {
    final date = t.toIso8601String().substring(0, 10);
    final p = date.split('-');
    final base = ['${p[2]}/${p[1]}/${p[0]}', '$followers', '10', '500'];
    final row = edit == null ? base : edit(date, base);
    if (row != null) lines.add(row.join(';'));
    followers += 5;
  }
  return lines.join('\n');
}

AccountImport read(String csv, {String start = '2026-11-01', String end = '2026-11-30'}) {
  final table = parseCsv(csv);
  return rowsToAccountStats(
    table,
    guessAccountMapping(table.headers),
    order: DateOrder.dmy,
    periodStart: start,
    periodEnd: end,
  );
}

void main() {
  test('correspondance proposée (français, anglais) ; la portée n’est pas proposée', () {
    expect(guessAccountMapping(['Date', 'Abonnés', 'Interactions', 'Portée']), {
      'date': 0,
      'followers': 1,
      'interactions': 2,
    });
    expect(guessAccountMapping(['Day', 'Lifetime followers', 'Engagements']), {
      'date': 0,
      'followers': 1,
      'interactions': 2,
    });
    expect(guessAccountMapping(['Jour', 'Total abonnés (lifetime)', 'Reach']), {
      'date': 0,
      'followers': 1,
      'interactions': null,
    });
  });

  test('série complète avec la veille : début = veille, fin = dernier jour, interactions = somme des 30 jours', () {
    final r = read(series('2026-10-31', '2026-11-30'));
    expect((r.followersStart.value, r.followersStart.basis), (1000, 'total du 31/10/2026, veille du début'));
    expect((r.followersEnd.value, r.followersEnd.basis), (1150, 'total du 30/11/2026, dernier jour'));
    expect((r.interactions.value, r.interactions.basis), (300, 'somme des 30 jours de la période'));
    expect((r.daysCovered, r.periodDays), (30, 30));
  });

  test('sans la veille : premier jour ; jour manquant : interactions N/D ; fin absente : N/D', () {
    final r = read(series('2026-11-01', '2026-11-29', (d, row) => d == '2026-11-10' ? null : row));
    expect((r.followersStart.value, r.followersStart.basis), (1000, 'total du 01/11/2026, premier jour'));
    expect((r.followersEnd.value, r.followersEnd.reason), (null, 'aucun total lisible au 30/11/2026'));
    expect(
      (r.interactions.value, r.interactions.reason),
      (null, '2 jour(s) de la période sans valeur lisible : total non calculé'),
    );
    expect(r.daysCovered, 28);
  });

  test('valeur illisible signalée et jamais lue comme 0 ; date en double écartée', () {
    final r = read(
      '${series('2026-11-01', '2026-11-30', (d, row) => d == '2026-11-30' ? [row[0], '1,234', '10', '0'] : (d == '2026-11-05' ? [row[0], row[1], 'dix', '0'] : row))}'
      '\n01/11/2026;999;10;0',
    );
    expect(r.followersEnd.value, isNull);
    expect((r.followersStart.value, r.followersStart.reason), (null, 'aucun total lisible au 01/11/2026 ni la veille'));
    expect(r.interactions.value, isNull);
    expect(r.duplicates, 1);
    expect([for (final i in r.issues) '${i.row}|${i.field}|${i.value}'], ['6|interactions|dix', '31|followers|1,234']);
  });

  test(
    'dans la saisie : source « export » si tout en vient, « saisie » si des valeurs sont gardées ; modification',
    () {
      AuditDraft base() =>
          AuditDraft(type: 'full', platform: Platform.instagram, periodStart: '2026-11-01', periodEnd: '2026-11-30');
      const label = 'export « stats.csv », empreinte SHA-256 0123456789ab';
      final pure = base();
      applyAccountImport(pure, followersStart: 1000, followersEnd: 1150, interactions: 300, label: label);
      expect(
        (
          pure.accountEnabled,
          pure.accountSource,
          pure.followersStart,
          pure.followersEnd,
          pure.interactions,
          pure.accountReach,
        ),
        (true, sc.EvidenceSource.export, '1000', '1150', '300', ''),
      );
      expect(pure.accountImportLabel, label);
      var n = 0;
      final built = toAuditData(
        pure,
        AuditContext(
          sector: 'mode',
          timezone: 'Africa/Ouagadougou',
          newId: () => '00000000-0000-4000-8000-${(++n).toString().padLeft(12, '0')}',
          nowIso: '2026-12-02T10:00:00.000Z',
        ),
      );
      expect([
        for (final s in built.sources) s.provenance,
      ], contains('Statistiques du compte Instagram, 2026-11-01 → 2026-11-30 (export) ($label)'));
      final withReach = base()..accountReach = '9 000';
      applyAccountImport(withReach, followersEnd: 1150, label: label);
      expect(
        (withReach.accountSource, withReach.accountImportLabel),
        (sc.EvidenceSource.manualEntry, '$label, complété à la saisie'),
      );
      pure.markAccountEdited();
      expect(
        (pure.accountSource, pure.accountImportLabel),
        (sc.EvidenceSource.manualEntry, '$label, puis modifié à la saisie'),
      );
      final manual = base()..markAccountEdited();
      expect((manual.accountSource, manual.accountImportLabel), (sc.EvidenceSource.manualEntry, null));
    },
  );
}
