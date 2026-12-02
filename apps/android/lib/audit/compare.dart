import 'package:strateo_score_engine/strateo_score_engine.dart' as sc;

import '../data/audits.dart';

const issueLabels = {
  sc.ComparabilityIssue.platformMismatch: 'Les deux audits ne portent pas sur le même réseau.',
  sc.ComparabilityIssue.frameworkVersionMismatch: 'Les deux audits n’utilisent pas la même version du référentiel.',
  sc.ComparabilityIssue.modeMismatch: 'Les deux audits n’utilisent pas la même méthode d’analyse.',
  sc.ComparabilityIssue.periodDurationMismatch: 'Les durées des périodes analysées diffèrent de plus de 10 %.',
  sc.ComparabilityIssue.invalidPeriod: 'La période d’un des deux audits est invalide.',
  sc.ComparabilityIssue.noCommonCriteria: 'Aucun critère n’a été évalué dans les deux audits.',
};

/// Méthode de l'audit : « ai » dès qu'un critère a été apprécié par l'IA, sinon « core » (parité Web).
String auditMode(AuditDetail a) => a.criteria.any((c) => c.method == 'ai' || c.method == 'hybrid') ? 'ai' : 'core';

/// Instantané pour le moteur : critères avec leurs preuves enregistrées (source et confiance).
sc.AuditSnapshot toSnapshot(AuditDetail a) {
  final evidence = {for (final e in a.evidence) e.id: e};
  final s = a.summary;
  return sc.AuditSnapshot(
    platform: s.platform,
    frameworkVersion: a.frameworkVersion,
    mode: auditMode(a),
    periodStart: s.periodStart.substring(0, 10),
    periodEnd: s.periodEnd.substring(0, 10),
    inputs: [
      for (final c in a.criteria)
        sc.CriterionInput(
          criterionId: c.criterionId,
          status: sc.CriterionStatus.fromWire(c.status),
          score: c.status == 'evaluated' ? c.score : null,
          evidence: [
            for (final id in c.evidenceIds)
              if (evidence[id] case final e?)
                sc.EvidenceInput(id: id, source: sc.EvidenceSource.fromWire(e.source), confidence: e.confidence),
          ],
        ),
    ],
  );
}

class CriterionChange {
  const CriterionChange(this.criterionId, this.before, this.after);
  final String criterionId;
  final double before;
  final double after;
  double get change => after - before;
}

class Comparison {
  const Comparison(this.result, this.changes);
  final sc.ComparisonResult result;
  final List<CriterionChange> changes;
}

/// Compare un audit à un audit de référence avec le moteur (mêmes règles que le Web, ADR-0025) ;
/// null si les données enregistrées sont incomplètes (preuve manquante, valeur hors bornes).
Comparison? compare(sc.Framework framework, AuditDetail reference, AuditDetail current) {
  final sc.ComparisonResult result;
  try {
    result = sc.compareAudits(framework, toSnapshot(reference), toSnapshot(current));
  } on Object {
    return null;
  }
  final before = {for (final c in reference.criteria) c.criterionId: c.score};
  final after = {for (final c in current.criteria) c.criterionId: c.score};
  final changes = [for (final id in result.commonCriteria) CriterionChange(id, before[id] ?? 0, after[id] ?? 0)]
    ..sort((x, y) => y.change.abs().compareTo(x.change.abs()));
  return Comparison(result, changes);
}

bool _finished(AuditSummary s) => s.status == 'completed' || s.status == 'partial';
String _key(AuditSummary s) => '${s.periodEnd.substring(0, 10)}|${s.completedAt ?? ''}';

/// Audits terminés antérieurs (fin de période, puis date de réalisation), du plus récent au plus ancien.
List<AuditSummary> earlierAudits(List<AuditSummary> all, AuditSummary current) => [
  for (final s in all)
    if (s.id != current.id && _finished(s) && _key(s).compareTo(_key(current)) < 0) s,
]..sort((a, b) => _key(b).compareTo(_key(a)));
