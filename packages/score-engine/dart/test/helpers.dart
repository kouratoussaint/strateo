import 'dart:convert';
import 'dart:io';

import 'package:strateo_score_engine/strateo_score_engine.dart';

/// Racine du dépôt (les tests s'exécutent depuis packages/score-engine/dart).
final String repoRoot = Directory.current.uri.resolve('../../../').toFilePath();

Object? readJson(String relative) => jsonDecode(File('$repoRoot$relative').readAsStringSync());

final Framework framework = Framework.fromJson(readJson('frameworks/reference.json')! as Map<String, Object?>);

/// Construit les entrées selon tests/fixtures/score/README.md (identique au helper TS).
List<CriterionInput> buildInputs(Map<String, Object?> spec) {
  final dims = spec['dimensions'] as Map<String, Object?>?;
  final crits = spec['criteria'] as Map<String, Object?>?;
  final inputs = <CriterionInput>[];
  for (final d in framework.dimensions) {
    for (final c in d.criteria) {
      Object? s;
      if (crits != null && crits.containsKey(c.id)) {
        s = crits[c.id];
      } else if (dims != null && dims.containsKey(d.id)) {
        s = dims[d.id];
      } else {
        s = spec['default'];
      }
      if (s == null) continue;
      final m = s as Map<String, Object?>;
      final status = CriterionStatus.fromWire(m['status']! as String);
      final evidenceSpec = m.containsKey('evidence')
          ? (m['evidence']! as List<Object?>)
          : (status == CriterionStatus.evaluated
                ? const <Object?>[
                    {'source': 'export'},
                  ]
                : const <Object?>[]);
      var i = 0;
      final evidence = [
        for (final e in evidenceSpec)
          EvidenceInput.fromJson({...(e! as Map<String, Object?>), 'id': '${c.id}-e${i++}'}),
      ];
      inputs.add(
        CriterionInput(
          criterionId: c.id,
          status: status,
          score: m['score'] == null ? null : (m['score']! as num).toDouble(),
          evidence: evidence,
          methodCoefficient: m['methodCoefficient'] == null ? null : (m['methodCoefficient']! as num).toDouble(),
        ),
      );
    }
  }
  for (final e in (spec['extraInputs'] as List<Object?>? ?? const [])) {
    inputs.add(CriterionInput.fromJson(e! as Map<String, Object?>));
  }
  return inputs;
}
