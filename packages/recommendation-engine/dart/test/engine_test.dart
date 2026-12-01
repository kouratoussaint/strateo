import 'dart:convert';

import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

void main() {
  test('règles intégrées : au moins 150, identiques au référentiel JSON', () {
    expect(defaultRules.rules.length, greaterThanOrEqualTo(150));
    final file = asList(asMap(readJson('frameworks/recommendation-rules.json'))['rules']);
    expect(defaultRules.rules.length, file.length);
    for (var i = 0; i < file.length; i++) {
      expect(defaultRules.rules[i].id, asMap(file[i])['id']);
    }
  });

  test('priorité 0,4/0,3/0,2/0,1 et niveaux', () {
    expect(priorityScore(const PriorityInputs(80, 95, 80, 100)), closeTo(86.5, 1e-12));
    expect(priorityLevel(80), 'very_high');
    expect(priorityLevel(79.999), 'high');
    expect(priorityLevel(40), 'medium');
    expect(priorityLevel(39.99), 'low');
  });

  group('cas de référence établis à la main', () {
    for (final raw in asList(asMap(readJson('tests/fixtures/recommendations/cases.json'))['cases'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = evaluateRules(inputFrom(c['input']));
        final exp = asMap(c['expected']);
        expect([for (final x in r.recommendations) x.ruleId], exp['ruleIds']);
        expect([for (final x in r.recommendations) x.priorityLevel], exp['levels']);
        expect([for (final s in r.suppressed) s.ruleId], exp['suppressed']);
      });
    }
  });

  group('entrées et règles invalides rejetées', () {
    RecommendationInput base({
      Map<String, CriterionState>? criteria,
      Map<String, FactValue>? facts,
      String? platform,
    }) => RecommendationInput(framework: framework, criteria: criteria ?? {}, facts: facts ?? {}, platform: platform);
    final cases = <String, RecommendationInput>{
      'critère inconnu': base(criteria: {'XYZ_001': const CriterionState(status: 'evaluated', score: 50)}),
      'note hors bornes': base(criteria: {'PROFILE_001': const CriterionState(status: 'evaluated', score: 101)}),
      'note sur un critère N/D': base(criteria: {'PROFILE_001': const CriterionState(status: 'unavailable', score: 0)}),
      'fait inconnu': base(facts: {'profile.inconnu': FactValue(1)}),
      'fait de mauvais type': base(facts: {'profile.bio_present': FactValue(1)}),
      'plateforme inconnue': base(platform: 'Snapchat'),
    };
    for (final e in cases.entries) {
      test(e.key, () => expect(() => evaluateRules(e.value), throwsA(isA<RecommendationInputError>())));
    }
    test('jeu de règles mal formé', () {
      final data = asMap(jsonDecode(rulesJson));
      final rules = asList(data['rules']);
      final first = Map<String, Object?>.of(asMap(rules[0]));
      first['when'] = {'fact': 'profile.bio_present', 'op': 'lt'};
      expect(
        () => loadRules(
          jsonEncode({
            ...data,
            'rules': [first, ...rules.skip(1)],
          }),
        ),
        throwsA(isA<RecommendationInputError>()),
      );
      final dup = Map<String, Object?>.of(asMap(rules[1]))..['id'] = 'REC_001';
      expect(
        () => loadRules(
          jsonEncode({
            ...data,
            'rules': [rules[0], dup, ...rules.skip(2)],
          }),
        ),
        throwsA(isA<RecommendationInputError>()),
      );
    });
  });
}
