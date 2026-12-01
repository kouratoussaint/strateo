import 'package:strateo_recommendation_engine/strateo_recommendation_engine.dart' as rec;
import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import 'facts.dart';
import 'scoring.dart';
import 'types.dart';

const List<String> _platforms = ['Facebook', 'Instagram', 'TikTok', 'LinkedIn', 'YouTube'];

rec.FrameworkInfo _info(sc.Framework f) => rec.FrameworkInfo(f.version, [
  for (final d in f.dimensions)
    rec.FrameworkDimensionInfo(d.id, d.weight, [for (final c in d.criteria) rec.FrameworkCriterionInfo(c.id, c.label)]),
], f.platformWeights);

/// Audit complet en mode Core (miroir de runCoreAudit en TypeScript).
CoreAuditResult runCoreAudit(sc.Framework framework, AuditData data, {CoreScoring? scoring}) {
  final platform = data.platform;
  if (platform != null && !_platforms.contains(platform)) throw AuditInputError('plateforme inconnue : $platform');
  if (!auditTypes.contains(data.type)) throw AuditInputError('type d’audit inconnu : ${data.type}');
  final derived = deriveFacts(data);
  for (final a in data.assessments) {
    final known = derived.sources[a.ref.id];
    if (known != null && known.source != a.ref.source) {
      throw AuditInputError('preuve ${a.ref.id} déclarée avec deux sources');
    }
  }
  final allSources = <String, SourceRef>{...derived.sources, for (final a in data.assessments) a.ref.id: a.ref};

  final criteria = scoreCriteria(
    framework,
    type: data.type,
    platform: platform,
    facts: derived.facts,
    assessments: data.assessments,
    scoring: scoring,
  );
  sc.EvidenceInput evidenceOf(String id) {
    final s = allSources[id]!;
    return sc.EvidenceInput(id: id, source: s.source, confidence: s.confidence);
  }

  final inputs = [
    for (final c in criteria)
      c.status == 'evaluated'
          ? sc.CriterionInput(
              criterionId: c.criterionId,
              status: sc.CriterionStatus.evaluated,
              score: c.score,
              evidence: [for (final id in c.evidenceIds) evidenceOf(id)],
            )
          : sc.CriterionInput(criterionId: c.criterionId, status: sc.CriterionStatus.fromWire(c.status), score: null),
  ];
  final score = sc.computeScore(framework, inputs, platform: platform);

  final states = <String, rec.CriterionState>{
    for (final c in criteria)
      c.criterionId: c.status == 'not_applicable'
          ? const rec.CriterionState(status: 'not_applicable', score: null)
          : rec.CriterionState(status: c.status, score: c.score, evidenceIds: c.evidenceIds),
  };
  final recommendations = rec.evaluateRules(
    rec.RecommendationInput(
      framework: _info(framework),
      platform: platform,
      sector: data.sector,
      criteria: states,
      facts: derived.facts,
    ),
  );
  return CoreAuditResult(
    type: data.type,
    scope: scopeOf(framework, data.type, scoring),
    facts: derived.facts,
    criteria: criteria,
    score: score,
    recommendations: recommendations,
    finalStatus: score.status == sc.ScoreStatus.published ? 'completed' : 'partial',
  );
}
