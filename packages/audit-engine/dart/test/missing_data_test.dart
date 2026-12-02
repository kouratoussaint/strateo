import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Recommandations « donnée à fournir » justes (ADR-0054, parité TS missing-data.test.ts).
void main() {
  test('cas 26 du corpus (audit complet) (liste complète, statistiques) sans objectifs', () {
    final cases = asList(asMap(readJson('tests/fixtures/audit/parity-corpus.json'))['cases']);
    final json = {...asMap(asMap(cases.firstWhere((c) => asMap(c)['id'] == 26))['data'])}..remove('objectives');
    final r = runCoreAudit(framework, AuditData.fromJson(json));
    final titles = [for (final x in r.recommendations.recommendations) x.title];
    expect(r.facts['content.posts_analyzed'], isNotNull);
    expect(titles, isNot(contains('Publications non fournies')));
    expect(titles, isNot(contains('Statistiques non fournies')));
    expect(titles, isNot(contains('Liste des publications incomplète')));
    expect(r.criteria.firstWhere((c) => c.criterionId == 'ENGAGEMENT_001').status, 'unavailable');
    expect(titles, contains('Objectif d’engagement non indiqué'));
    for (final x in r.recommendations.recommendations) {
      expect(x.kpi, isNot(matches(RegExp(r'[A-Z]+_\d{3}'))));
    }
  });

  test('critère non disponible : faits de la grille non fournis (ADR-0054)', () {
    final r = runCoreAudit(
      framework,
      AuditData.fromJson({
        'type': 'full',
        'platform': 'Instagram',
        'sector': null,
        'period': {'start': '2026-11-01', 'end': '2026-11-30'},
      }),
    );
    CriterionEvaluation c(String id) => r.criteria.firstWhere((x) => x.criterionId == id);
    expect(c('PROFILE_001').status, 'unavailable');
    expect(c('PROFILE_001').missing, ['profile.name_present', 'profile.name_matches_brand']);
    expect(r.criteria.where((x) => x.status != 'unavailable').every((x) => x.missing.isEmpty), isTrue);
  });
}
