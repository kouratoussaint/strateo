import 'package:strateo_editorial_engine/strateo_editorial_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Le moteur Dart doit reproduire exactement les résultats du moteur TS (ADR-0007).
void main() {
  final corpus = asMap(readJson('tests/fixtures/editorial/parity-corpus.json'));

  test('textes (${asList(corpus['text']).length} cas)', () {
    for (final raw in asList(corpus['text'])) {
      final c = asMap(raw);
      final r = analyzeText(c['text']! as String, keywords: strings(c['keywords']));
      final expected = asMap(c['expected']);
      expect(r.toJson().keys.toSet(), expected.keys.toSet(), reason: 'cas ${c['id']} clés');
      expect(diff(r.toJson(), expected), isNull, reason: 'cas ${c['id']}');
    }
  });

  test('ensembles de textes (${asList(corpus['sets']).length} cas)', () {
    for (final raw in asList(corpus['sets'])) {
      final c = asMap(raw);
      final r = analyzeTexts(strings(c['texts']), keywords: strings(c['keywords']));
      final expected = asMap(c['expected']);
      expect(r.toJson().keys.toSet(), expected.keys.toSet(), reason: 'cas ${c['id']} clés');
      expect(diff(r.toJson(), expected), isNull, reason: 'cas ${c['id']}');
    }
  });

  test('pas de dégénérescence sur un texte de taille maximale', () {
    final sw = Stopwatch()..start();
    analyzeText('1' * 20000);
    analyzeText('${'#' * 10000}${'a' * 10000}');
    analyzeText('a@' * 10000);
    expect(sw.elapsedMilliseconds, lessThan(2000));
  });
}
