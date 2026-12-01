import 'package:strateo_analytics_engine/strateo_analytics_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Le moteur Dart doit reproduire les résultats du moteur TS à 1e-9 près (ADR-0007).
void main() {
  final corpus = asMap(readJson('tests/fixtures/analytics/parity-corpus.json'));
  void check(bool ok, String reason) => expect(ok, isTrue, reason: reason);

  test('publications (${asList(corpus['posts']).length} cas)', () {
    for (final raw in asList(corpus['posts'])) {
      final c = asMap(raw);
      final r = analyzePosts(postsFrom(c['posts']), PostAnalysisOptions.fromJson(asMap(c['options'])));
      expectPostAnalysis(r, asMap(c['expected']), 'cas ${c['id']}', check);
    }
  });

  test('comptes (${asList(corpus['account']).length} cas)', () {
    for (final raw in asList(corpus['account'])) {
      final c = asMap(raw);
      final r = analyzeAccount(AccountInput.fromJson(asMap(c['input'])));
      final exp = asMap(c['expected']);
      check(r.metrics.length == exp.length, 'cas ${c['id']} nombre');
      for (final e in exp.entries) {
        check(metricMatches(metricOf(r.metrics, MetricKey.fromWire(e.key)), e.value), 'cas ${c['id']} ${e.key}');
      }
    }
  });

  test('croissance des interactions (${asList(corpus['growth']).length} cas)', () {
    for (final raw in asList(corpus['growth'])) {
      final c = asMap(raw);
      final m = interactionsGrowth(
        PeriodTotal.fromJson(asMap(c['current'])),
        PeriodTotal.fromJson(asMap(c['previous'])),
      );
      check(metricMatches(m, c['expected']), 'cas ${c['id']}');
    }
  });
}
