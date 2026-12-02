import 'dart:io';

import 'package:strateo_audit_engine/strateo_audit_engine.dart';
import 'package:test/test.dart';

import 'helpers.dart';

/// Forme compacte identique à compact() du corpus TypeScript.
Map<String, Object?> compact(CoreAuditResult r) => {
  'finalStatus': r.finalStatus,
  'scope': r.scope,
  'facts': {
    for (final e in r.facts.entries) e.key: [e.value.value, e.value.evidenceIds],
  },
  'criteria': [
    for (final c in r.criteria) [c.criterionId, c.status, c.score, c.origin, c.band, c.evidenceIds, c.missing],
  ],
  'score': {
    'status': r.score.status.wire,
    'globalScore': r.score.globalScore,
    'coverage': r.score.coverage,
    'reliability': r.score.reliability,
  },
  'recommendations': [
    for (final x in r.recommendations.recommendations) [x.ruleId, x.priority, x.evidenceIds],
  ],
  'suppressed': [for (final s in r.recommendations.suppressed) s.ruleId],
};

void main() {
  group('audits établis à la main', () {
    for (final raw in asList(asMap(readJson('tests/fixtures/audit/cases.json'))['cases'])) {
      final c = asMap(raw);
      test(c['id'], () {
        final r = runCoreAudit(framework, AuditData.fromJson(asMap(c['data'])));
        final exp = asMap(c['expected']);
        final facts = exp['facts'] as Map<String, Object?>?;
        if (facts != null) {
          expect(diff({for (final e in r.facts.entries) e.key: e.value.value}, facts), isNull);
        }
        final scores = {
          for (final x in r.criteria)
            if (x.status == 'evaluated') x.criterionId: x.score,
        };
        expect(diff(scores, exp['scores']), isNull);
        for (final id in (exp['notApplicable'] as List<Object?>? ?? const [])) {
          expect(r.criteria.firstWhere((x) => x.criterionId == id).status, 'not_applicable');
        }
        for (final e in (exp['origins'] as Map<String, Object?>? ?? const {}).entries) {
          expect(r.criteria.firstWhere((x) => x.criterionId == e.key).origin, e.value);
        }
        final ids = [for (final x in r.recommendations.recommendations) x.ruleId];
        for (final id in (exp['recommendationsInclude'] as List<Object?>? ?? const [])) {
          expect(ids, contains(id));
        }
        for (final id in (exp['recommendationsExclude'] as List<Object?>? ?? const [])) {
          expect(ids, isNot(contains(id)));
        }
      });
    }
  });

  test('pipeline : transitions identiques à la fonction SQL', () {
    final sql = File('${repoRoot}supabase/migrations/20261201180400_audits.sql').readAsStringSync();
    final start = sql.indexOf('audit_transition_allowed');
    final body = sql.substring(start, sql.indexOf(r'$$;', start));
    final pairs = {for (final m in RegExp(r"\('(\w+)', '(\w+)'\)").allMatches(body)) '${m[1]}>${m[2]}'};
    for (final from in auditStatuses) {
      for (final to in auditStatuses) {
        expect(canTransition(from, to), from == to || pairs.contains('$from>$to'), reason: '$from → $to');
      }
    }
    expect(progress('scoring'), closeTo(4 / 6, 1e-12));
    expect(progress('failed'), isNull);
    expect(nextStage('queued'), 'validating');
  });

  group('parité avec le moteur TypeScript', () {
    final corpus = asMap(readJson('tests/fixtures/audit/parity-corpus.json'));
    test('${asList(corpus['cases']).length} audits pseudo-aléatoires', () {
      for (final raw in asList(corpus['cases'])) {
        final c = asMap(raw);
        final r = runCoreAudit(framework, AuditData.fromJson(asMap(c['data'])));
        expect(diff(compact(r), c['expected']), isNull, reason: 'cas ${c['id']}');
      }
    });
  });

  test('entrées invalides rejetées', () {
    AuditData base({List<ManualFact> manual = const [], List<Assessment> assessments = const [], String? platform}) =>
        AuditData.fromJson({
          'type': 'full',
          'platform': platform,
          'sector': null,
          'period': {'start': '2026-11-01', 'end': '2026-11-30'},
          'manualFacts': [
            for (final m in manual) {'id': m.ref.id, 'source': m.ref.source.wire, 'key': m.key, 'value': m.value},
          ],
          'assessments': [
            for (final a in assessments)
              {'id': a.ref.id, 'source': a.ref.source.wire, 'criterionId': a.criterionId, 'score': a.score},
          ],
        });
    final ref = SourceRef.fromJson({'id': 'm', 'source': 'manual_entry'});
    for (final data in [
      base(manual: [ManualFact(ref, 'x.y', 1)]),
      base(manual: [ManualFact(ref, 'service.response_rate', true)]),
      base(assessments: [Assessment(ref, 'PROFILE_001', 50)]),
      base(assessments: [Assessment(ref, 'CONTENT_001', 60)]),
      base(platform: 'Snapchat'),
    ]) {
      expect(() => runCoreAudit(framework, data), throwsA(isA<AuditInputError>()));
    }
  });
}
