import 'package:strateo_editorial_engine/strateo_editorial_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

void main() {
  final cases = asMap(readJson('tests/fixtures/editorial/cases.json'));
  List<String> keywordsOf(Object? options) => strings((options as Map<String, Object?>?)?['keywords']);

  group('analyzeText — cas établis à la main', () {
    for (final raw in asList(cases['text'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = analyzeText(c['text']! as String, keywords: keywordsOf(c['options']));
        expect(diff(r.toJson(), c['expected']), isNull);
      });
    }
  });

  group('entrées invalides rejetées', () {
    for (final raw in asList(cases['errors'])) {
      final c = asMap(raw);
      test(c['id'], () {
        expect(
          () => analyzeText(textOf(c['text']), keywords: keywordsOf(c['options'])),
          throwsA(isA<EditorialInputError>()),
        );
      });
    }
  });

  group('analyzeTexts', () {
    for (final raw in asList(cases['texts'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = analyzeTexts(strings(c['texts']), keywords: keywordsOf(c['options']));
        expect(diff(r.toJson(), c['expected']), isNull);
      });
    }
  });
}
