import 'dart:convert';

import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Performance mesurée (phase 12, ADR-0052, parité TS performance.test.ts) : objectif « score < 1 s ». Audit Core
/// complet sur le cas le plus fourni du corpus de parité porté à 1 000 publications et 20 visuels. Médiane de 5 passages.
Map<String, Object?> heavyAuditData() {
  final cases = asList(asMap(readJson('tests/fixtures/audit/parity-corpus.json'))['cases']);
  var base = asMap(asMap(cases.first)['data']);
  for (final c in cases) {
    final data = asMap(asMap(c)['data']);
    if (jsonEncode(data).length > jsonEncode(base).length) base = data;
  }
  final posts = asMap(base['posts']);
  final items = asList(posts['items']);
  final images = asList(base['images']);
  return {
    ...base,
    'posts': {
      ...posts,
      'items': [
        for (var i = 0; i < 1000; i++) {...asMap(items[i % items.length]), 'id': 'p$i'},
      ],
    },
    'images': [
      for (var i = 0; i < 20; i++) {...asMap(images[i % images.length]), 'id': 'img$i'},
    ],
  };
}

void main() {
  test('audit Core complet en moins d’une seconde (1 000 publications, 20 visuels)', () {
    final data = AuditData.fromJson(heavyAuditData());
    final runs = <int>[];
    for (var i = 0; i < 5; i++) {
      final watch = Stopwatch()..start();
      final result = runCoreAudit(framework, data);
      runs.add(watch.elapsedMicroseconds);
      expect(result.score, isNotNull);
    }
    runs.sort();
    final median = runs[2] / 1000;
    // ignore: avoid_print
    print('audit Core (Dart) : médiane ${median.toStringAsFixed(1)} ms sur 5 passages');
    expect(median, lessThan(1000));
  });
}
