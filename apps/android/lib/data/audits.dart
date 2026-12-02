import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../audit/readable.dart';
import '../offline/read_cache.dart';

import 'profiles.dart';

class AuditSummary {
  const AuditSummary({
    required this.id,
    required this.workspaceId,
    required this.type,
    required this.platform,
    required this.periodStart,
    required this.periodEnd,
    required this.status,
    this.completedAt,
    this.scoreStatus,
    this.globalScore,
    this.coverage,
  });

  final String id;
  final String workspaceId;
  final String type;
  final String? platform;
  final String periodStart;
  final String periodEnd;
  final String status;
  final String? completedAt;
  final String? scoreStatus;

  /// Score global non arrondi ; null s'il n'est pas publiable (jamais 0 par défaut).
  final double? globalScore;
  final double? coverage;
}

class StoredCriterion {
  const StoredCriterion({
    required this.criterionId,
    required this.status,
    this.score,
    this.justification,
    this.method = 'algorithmic',
    this.evidenceIds = const [],
  });

  final String criterionId;
  final String status;
  final double? score;
  final String? justification;

  /// algorithmic, hybrid, ai ou manual.
  final String method;
  final List<String> evidenceIds;
}

class StoredDimension {
  const StoredDimension({required this.dimensionId, required this.excluded, this.score, this.coverage});

  final String dimensionId;
  final bool excluded;
  final double? score;
  final double? coverage;
}

class StoredRecommendation {
  const StoredRecommendation({
    required this.id,
    required this.observation,
    required this.action,
    this.criterionId,
    this.priority,
    this.priorityLevel,
    this.costFcfa,
    this.effort,
    this.kpi,
    this.basis,
    this.status = 'open',
  });

  final String id;
  final String? criterionId;
  final String observation;
  final String action;
  final double? priority;
  final String? priorityLevel;
  final double? costFcfa;
  final String? effort;
  final String? kpi;
  final String? basis;

  /// open, accepted (retenue dans un plan), dismissed ou done.
  final String status;
}

class StoredEvidence {
  const StoredEvidence({
    required this.id,
    required this.source,
    required this.provenance,
    this.excerpt,
    this.confidence,
  });

  final String id;
  final String source;
  final String provenance;
  final String? excerpt;

  /// Confiance 0–1 (OCR, IA), null pour les autres sources.
  final double? confidence;
}

class AuditDetail {
  const AuditDetail({
    required this.summary,
    required this.frameworkVersion,
    required this.reliability,
    required this.engineVersion,
    required this.dimensions,
    required this.criteria,
    required this.recommendations,
    required this.evidence,
  });

  final AuditSummary summary;
  final String frameworkVersion;
  final double? reliability;
  final String? engineVersion;
  final List<StoredDimension> dimensions;
  final List<StoredCriterion> criteria;
  final List<StoredRecommendation> recommendations;
  final List<StoredEvidence> evidence;
}

/// Audit d'un espace quelconque de l'utilisateur, avec le nom de l'espace (écran Audits, ADR-0041).
class AuditListItem {
  const AuditListItem({required this.summary, required this.workspaceName, this.workspaceArchived = false});

  final AuditSummary summary;
  final String workspaceName;
  final bool workspaceArchived;
}

/// Recommandation rattachée à son audit (écran Conseils, ADR-0041).
class AdviceItem {
  const AdviceItem({required this.recommendation, required this.auditId, required this.workspaceId});

  final StoredRecommendation recommendation;
  final String auditId;
  final String workspaceId;
}

/// Audits relus pour l'écran Audits (les plus récents ; la fiche de chaque espace garde son propre historique).
const auditsListMax = 200;

abstract interface class AuditRepository {
  Future<String> save(Map<String, Object?> payload);
  Future<List<AuditSummary>> listForWorkspace(String workspaceId);
  Future<AuditDetail> get(String auditId);

  /// Audits de tous les espaces accessibles (RLS), du plus récent au plus ancien, [auditsListMax] au plus.
  Future<List<AuditListItem>> listAll();

  /// Recommandations des audits indiqués (écran Conseils), dans l'ordre de priorité.
  Future<List<AdviceItem>> listRecommendations(List<String> auditIds);

  /// Suppression de l'historique avec ses résultats et ses plans (delete_audit, ADR-0025) ; false si déjà absent.
  Future<bool> remove(String auditId);
}

double? _num(Object? v) => switch (v) {
  final num n => n.toDouble(),
  final String s => double.tryParse(s),
  _ => null,
};

Map<String, Object?>? _one(Object? v) => switch (v) {
  final Map<String, Object?> m => m,
  final List<Object?> l when l.isNotEmpty => l.first as Map<String, Object?>?,
  _ => null,
};

const _priorityOrder = {'very_high': 0, 'high': 1, 'medium': 2, 'low': 3};

AuditSummary auditSummaryFromRow(Map<String, Object?> row) {
  final score = _one(row['audit_scores']);
  return AuditSummary(
    id: row['id']! as String,
    workspaceId: row['workspace_id']! as String,
    type: row['type']! as String,
    platform: row['platform'] as String?,
    periodStart: row['period_start']! as String,
    periodEnd: row['period_end']! as String,
    status: row['status']! as String,
    completedAt: row['completed_at'] as String?,
    scoreStatus: score?['status'] as String?,
    globalScore: _num(score?['global_score']),
    coverage: _num(score?['coverage']),
  );
}

/// Ordre d'affichage : niveau de priorité, puis priorité calculée décroissante.
int compareByPriority(StoredRecommendation a, StoredRecommendation b) {
  final byLevel = (_priorityOrder[a.priorityLevel] ?? 9).compareTo(_priorityOrder[b.priorityLevel] ?? 9);
  return byLevel != 0 ? byLevel : (b.priority ?? -1).compareTo(a.priority ?? -1);
}

/// Recommandations triées par niveau de priorité puis par priorité décroissante.
List<StoredRecommendation> sortRecommendations(List<StoredRecommendation> list) => [...list]..sort(compareByPriority);

StoredRecommendation storedRecommendationFromRow(Map<String, Object?> r) => StoredRecommendation(
  id: r['id']! as String,
  criterionId: r['criterion_id'] as String?,
  observation: r['observation']! as String,
  action: r['action']! as String,
  priority: _num(r['priority']),
  priorityLevel: r['priority_level'] as String?,
  costFcfa: _num(r['cost_fcfa']),
  effort: r['effort'] as String?,
  kpi: r['kpi'] as String?,
  basis: r['basis'] as String?,
  status: (r['status'] as String?) ?? 'open',
);

AuditListItem auditListItemFromRow(Map<String, Object?> row) {
  final w = _one(row['workspaces']);
  return AuditListItem(
    summary: auditSummaryFromRow(row),
    workspaceName: (w?['name'] as String?) ?? 'Espace',
    workspaceArchived: w?['status'] == 'archived',
  );
}

AdviceItem adviceItemFromRow(Map<String, Object?> r) => AdviceItem(
  recommendation: storedRecommendationFromRow(r),
  auditId: r['audit_id']! as String,
  workspaceId: r['workspace_id']! as String,
);

AuditDetail auditDetailFromRow(Map<String, Object?> row) {
  final score = _one(row['audit_scores']);
  List<Map<String, Object?>> list(String key) => (row[key] as List<Object?>? ?? const []).cast<Map<String, Object?>>();
  return AuditDetail(
    summary: auditSummaryFromRow(row),
    frameworkVersion: row['framework_version']! as String,
    reliability: _num(score?['reliability']),
    engineVersion: score?['engine_version'] as String?,
    dimensions: [
      for (final d in list('dimension_results'))
        StoredDimension(
          dimensionId: d['dimension_id']! as String,
          excluded: d['excluded'] == true,
          score: _num(d['score']),
          coverage: _num(d['coverage']),
        ),
    ],
    criteria: [
      for (final c in list('criterion_results'))
        StoredCriterion(
          criterionId: c['criterion_id']! as String,
          status: c['status']! as String,
          score: _num(c['score']),
          justification: readableJustification(c['justification'] as String?),
          method: (c['method'] as String?) ?? 'algorithmic',
          evidenceIds: [for (final id in (c['evidence_ids'] as List<Object?>? ?? const [])) id! as String],
        ),
    ],
    recommendations: withoutDuplicates(
      sortRecommendations([for (final r in list('recommendations')) storedRecommendationFromRow(r)]),
      (r) => r.observation,
    ),
    evidence: [
      for (final e in list('audit_evidence'))
        StoredEvidence(
          id: e['id']! as String,
          source: e['evidence_source']! as String,
          provenance: readableProvenance((_one(e['audit_sources'])?['provenance'] as String?) ?? 'Source non décrite'),
          excerpt: e['excerpt'] as String?,
          confidence: _num(e['confidence']),
        ),
    ],
  );
}

class SupabaseAuditRepository implements AuditRepository {
  SupabaseAuditRepository(this._client, [ReadCache? cache]) : _cache = cache ?? MemoryReadCache();

  final sb.SupabaseClient _client;
  final ReadCache _cache;
  static const _listColumns =
      'id, workspace_id, type, platform, period_start, period_end, status, completed_at, '
      'audit_scores(status, global_score, coverage)';
  static const _recommendationColumns =
      'id, criterion_id, observation, action, priority, priority_level, cost_fcfa, effort, kpi, basis, status';
  static const _allColumns = '$_listColumns, workspaces(name, status)';
  static const _adviceColumns = '$_recommendationColumns, audit_id, workspace_id';
  static const _detailColumns =
      'id, workspace_id, type, platform, period_start, period_end, status, completed_at, framework_version, '
      'audit_scores(status, global_score, score_level, coverage, coverage_level, reliability, engine_version), '
      'dimension_results(dimension_id, excluded, score, coverage), '
      'criterion_results(criterion_id, status, score, method, justification, evidence_ids), '
      'recommendations($_recommendationColumns), '
      'audit_evidence(id, evidence_source, confidence, excerpt, audit_sources(provenance))';

  Future<T> _run<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on DataError {
      rethrow;
    } on Object catch (e) {
      throw classifyDataError(e);
    }
  }

  @override
  Future<String> save(Map<String, Object?> payload) =>
      _run(() => _client.rpc<String>('save_core_audit', params: {'p_audit': payload}));

  @override
  Future<bool> remove(String auditId) => _run(() => _client.rpc<bool>('delete_audit', params: {'p_audit': auditId}));

  @override
  Future<List<AuditSummary>> listForWorkspace(String workspaceId) => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'audits:$workspaceId',
    shape: _listColumns,
    fetch: () => _client
        .from('audits')
        .select(_listColumns)
        .eq('workspace_id', workspaceId)
        .order('created_at', ascending: false)
        .limit(100),
    map: (raw) => [for (final r in rowsOf(raw)) auditSummaryFromRow(r)],
  );

  @override
  Future<List<AuditListItem>> listAll() => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'allAudits',
    shape: _allColumns,
    fetch: () => _client.from('audits').select(_allColumns).order('created_at', ascending: false).limit(auditsListMax),
    map: (raw) => [for (final r in rowsOf(raw)) auditListItemFromRow(r)],
  );

  @override
  Future<List<AdviceItem>> listRecommendations(List<String> auditIds) async {
    if (auditIds.isEmpty) return const [];
    return readThrough(
      _cache,
      userId: _client.auth.currentUser?.id,
      key: 'advice:${auditIds.join(',')}',
      shape: _adviceColumns,
      fetch: () => _client.from('recommendations').select(_adviceColumns).inFilter('audit_id', auditIds),
      map: (raw) =>
          [for (final r in rowsOf(raw)) adviceItemFromRow(r)]
            ..sort((a, b) => compareByPriority(a.recommendation, b.recommendation)),
    );
  }

  @override
  Future<AuditDetail> get(String auditId) => readThrough(
    _cache,
    userId: _client.auth.currentUser?.id,
    key: 'audit:$auditId',
    shape: _detailColumns,
    fetch: () => _client.from('audits').select(_detailColumns).eq('id', auditId).maybeSingle(),
    map: (raw) {
      final row = rowOf(raw);
      if (row == null) throw const DataError(DataErrorKind.notFound);
      return auditDetailFromRow(row);
    },
  );
}
