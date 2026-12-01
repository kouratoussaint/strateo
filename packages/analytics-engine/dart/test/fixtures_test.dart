import 'package:strateo_analytics_engine/strateo_analytics_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

void main() {
  final cases = asMap(readJson('tests/fixtures/analytics/cases.json'));
  void check(bool ok, String reason) => expect(ok, isTrue, reason: reason);

  group('analyzePosts — oracle indépendant', () {
    for (final raw in asList(cases['posts'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = analyzePosts(postsFrom(c['posts']), PostAnalysisOptions.fromJson(asMap(c['options'])));
        expectPostAnalysis(r, asMap(c['expected']), c['id']! as String, check);
      });
    }
  });

  group('entrées invalides rejetées (jamais corrigées)', () {
    for (final raw in asList(cases['errors'])) {
      final c = asMap(raw);
      test(c['id'], () {
        expect(
          () => analyzePosts(postsFrom(c['posts']), PostAnalysisOptions.fromJson(asMap(c['options']))),
          throwsA(isA<AnalyticsInputError>()),
        );
      });
    }
  });

  group('analyzeAccount', () {
    for (final raw in asList(cases['account'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = analyzeAccount(AccountInput.fromJson(asMap(c['input'])));
        for (final e in asMap(c['expected']).entries) {
          check(metricMatches(metricOf(r.metrics, MetricKey.fromWire(e.key)), e.value), '${c['id']} ${e.key}');
        }
      });
    }
  });

  group('interactionsGrowth', () {
    for (final raw in asList(cases['growth'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final m = interactionsGrowth(
          PeriodTotal.fromJson(asMap(c['current'])),
          PeriodTotal.fromJson(asMap(c['previous'])),
          durationTolerance: (c['durationTolerance'] as num?)?.toDouble(),
        );
        check(metricMatches(m, c['expected']), '${c['id']}');
      });
    }
  });

  group('calendrier en arithmétique entière', () {
    for (final raw in asList(cases['dates'])) {
      final d = asMap(raw);
      test(d['date'], () {
        expect(parseDay(d['date']! as String), d['day']);
        expect(weekdayIndex(d['day']! as int), d['weekday']);
      });
    }
    for (final raw in asList(cases['timestamps'])) {
      final t = asMap(raw);
      test('${t['ms']} ${t['utcOffsetMinutes']}', () {
        expect(localDay(t['ms']! as int, t['utcOffsetMinutes']! as int), t['day']);
        expect(localHour(t['ms']! as int, t['utcOffsetMinutes']! as int), t['hour']);
      });
    }
  });

  test('définitions identiques à la version TypeScript (clés et libellés)', () {
    expect(metricDefinitions.length, MetricKey.values.length);
    expect(unavailableReasonLabelsFr.length, UnavailableReason.values.length);
  });
}
