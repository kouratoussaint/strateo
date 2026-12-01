import 'package:strateo_score_engine/strateo_score_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

Matcher closeOrNull(Object? expected) => expected == null ? isNull : closeTo((expected as num).toDouble(), 1e-9);

void main() {
  final engine = readJson('tests/fixtures/score/engine-fixtures.json')! as Map<String, Object?>;

  group('fixtures du kit (niveau dimension)', () {
    for (final raw in readJson('tests/fixtures/score/kit-dimension-fixtures.json')! as List<Object?>) {
      final fx = raw! as Map<String, Object?>;
      test(fx['name'], () {
        final scores = fx['dimension_scores']! as List<Object?>;
        final dims = <String, Object?>{};
        for (var i = 0; i < framework.dimensions.length; i++) {
          final s = scores[i];
          dims[framework.dimensions[i].id] = s == null
              ? {'status': 'unavailable'}
              : {'status': 'evaluated', 'score': s};
        }
        final r = computeScore(framework, buildInputs({'dimensions': dims}));
        expect(r.globalScore, closeOrNull(fx['expected_score']));
        expect(r.coverage, closeOrNull(fx['expected_coverage']));
      });
    }
  });

  group('fixtures du moteur (niveau critère)', () {
    for (final raw in engine['score']! as List<Object?>) {
      final fx = raw! as Map<String, Object?>;
      test(fx['name'], () {
        final inputs = buildInputs(fx);
        final platform = fx['platform'] as String?;
        final exp = fx['expected']! as Map<String, Object?>;
        if (exp.containsKey('errorCodes')) {
          expect(
            () => computeScore(framework, inputs, platform: platform),
            throwsA(
              isA<ScoreInputError>().having(
                (e) => e.issues.map((i) => i.code.wire).toList(),
                'codes',
                exp['errorCodes'],
              ),
            ),
          );
          return;
        }
        final r = computeScore(framework, inputs, platform: platform);
        if (exp.containsKey('globalScore')) expect(r.globalScore, closeOrNull(exp['globalScore']));
        if (exp.containsKey('coverage')) expect(r.coverage, closeOrNull(exp['coverage']));
        if (exp.containsKey('reliability')) expect(r.reliability, closeOrNull(exp['reliability']));
        if (exp.containsKey('status')) expect(r.status.wire, exp['status']);
        if (exp.containsKey('scoreLevel')) expect(r.scoreLevel?.wire, exp['scoreLevel']);
        if (exp.containsKey('coverageLevel')) expect(r.coverageLevel?.wire, exp['coverageLevel']);
        if (exp.containsKey('weightsSource')) expect(r.weightsSource, exp['weightsSource']);
        if (exp.containsKey('evaluatedCount')) expect(r.evaluatedCount, exp['evaluatedCount']);
        if (exp.containsKey('unavailableCount')) expect(r.unavailableCount, exp['unavailableCount']);
        if (exp.containsKey('notApplicableCount')) expect(r.notApplicableCount, exp['notApplicableCount']);
        final dims = exp['dimensions'] as Map<String, Object?>? ?? const {};
        for (final entry in dims.entries) {
          final d = entry.value! as Map<String, Object?>;
          final actual = r.dimensions.firstWhere((x) => x.id == entry.key);
          if (d.containsKey('score')) expect(actual.score, closeOrNull(d['score']));
          if (d.containsKey('coverage')) expect(actual.coverage, closeOrNull(d['coverage']));
          if (d.containsKey('excluded')) expect(actual.excluded, d['excluded']);
        }
      });
    }
  });

  group('affichage', () {
    for (final raw in engine['display']! as List<Object?>) {
      final fx = raw! as Map<String, Object?>;
      test('${fx['kind']} ${fx['value']} → ${fx['text']}', () {
        final v = fx['value'] == null ? null : (fx['value']! as num).toDouble();
        expect(formatScoreFr(v, kind: fx['kind']! as String), fx['text']);
      });
    }
  });

  group('comparaison', () {
    AuditSnapshot snap(Map<String, Object?> s) => AuditSnapshot(
      platform: s['platform'] as String?,
      frameworkVersion: framework.version,
      mode: s['mode']! as String,
      periodStart: s['periodStart']! as String,
      periodEnd: s['periodEnd']! as String,
      inputs: buildInputs(s),
    );
    for (final raw in engine['comparison']! as List<Object?>) {
      final fx = raw! as Map<String, Object?>;
      test(fx['name'], () {
        final r = compareAudits(
          framework,
          snap(fx['previous']! as Map<String, Object?>),
          snap(fx['current']! as Map<String, Object?>),
        );
        final exp = fx['expected']! as Map<String, Object?>;
        expect(r.comparable, exp['comparable']);
        expect(r.issues.map((i) => i.wire).toList(), exp['issues']);
        expect(r.commonCriteria.length, exp['commonCount']);
        if (exp.containsKey('recomputedOnIntersection')) {
          expect(r.recomputedOnIntersection, exp['recomputedOnIntersection']);
        }
        if (exp.containsKey('previousScore')) expect(r.previous?.globalScore, closeOrNull(exp['previousScore']));
        if (exp.containsKey('currentScore')) expect(r.current?.globalScore, closeOrNull(exp['currentScore']));
        if (exp.containsKey('currentCoverage')) expect(r.current?.coverage, closeOrNull(exp['currentCoverage']));
        expect(r.delta, closeOrNull(exp['delta']));
      });
    }
  });

  test('borne les coefficients OCR et IA qualitative', () {
    expect(evidenceCoefficient(const EvidenceInput(id: 'a', source: EvidenceSource.ocr, confidence: 0.2)), 0.6);
    expect(evidenceCoefficient(const EvidenceInput(id: 'a', source: EvidenceSource.ocr, confidence: 0.99)), 0.9);
    expect(
      evidenceCoefficient(const EvidenceInput(id: 'a', source: EvidenceSource.aiQualitative, confidence: 0.95)),
      0.8,
    );
    expect(evidenceCoefficient(const EvidenceInput(id: 'a', source: EvidenceSource.manualEntry)), 0.65);
  });
}
