import 'package:strateo_score_engine/strateo_score_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Le moteur Dart doit reproduire EXACTEMENT (bit à bit) les résultats du moteur TS (ADR-0007).
void main() {
  final corpus = readJson('tests/fixtures/score/parity-corpus.json')! as Map<String, Object?>;
  final cases = corpus['cases']! as List<Object?>;

  test('le corpus vise la version courante du référentiel', () {
    expect(corpus['frameworkVersion'], framework.version);
    expect(cases, hasLength(200));
  });

  test('parité stricte sur ${cases.length} cas pseudo-aléatoires', () {
    var checked = 0;
    for (final raw in cases) {
      final c = raw! as Map<String, Object?>;
      final inputs = [
        for (final i in c['inputs']! as List<Object?>) CriterionInput.fromJson(i! as Map<String, Object?>),
      ];
      final r = computeScore(framework, inputs, platform: c['platform'] as String?);
      final exp = c['expected']! as Map<String, Object?>;
      final id = c['id'];
      double? d(Object? v) => v == null ? null : (v as num).toDouble();
      expect(r.status.wire, exp['status'], reason: 'cas $id status');
      expect(r.globalScore, d(exp['globalScore']), reason: 'cas $id globalScore');
      expect(r.coverage, d(exp['coverage']), reason: 'cas $id coverage');
      expect(r.reliability, d(exp['reliability']), reason: 'cas $id reliability');
      final dims = exp['dimensionScores']! as List<Object?>;
      for (var k = 0; k < dims.length; k++) {
        expect(r.dimensions[k].score, d(dims[k]), reason: 'cas $id dimension $k');
      }
      checked++;
    }
    expect(checked, cases.length);
  });
}
