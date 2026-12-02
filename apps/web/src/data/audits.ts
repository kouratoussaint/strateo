import type { SupabaseClient } from '@supabase/supabase-js';
import type { SaveAuditPayload } from '../audit/payload';
import { readableJustification, readableKpi, readableProvenance, withoutDuplicates } from '../audit/readable';
import { classifyDataError, DataError } from './profiles';

export type AuditStatus = 'draft' | 'queued' | 'validating' | 'preprocessing' | 'analyzing' | 'scoring' | 'generating' | 'completed' | 'partial' | 'failed' | 'cancelled';

export type AuditSummary = {
  readonly id: string;
  readonly workspaceId: string;
  readonly type: string;
  readonly platform: string | null;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly status: AuditStatus;
  readonly completedAt: string | null;
  readonly scoreStatus: string | null;
  /** Score global non arrondi ; null s'il n'est pas publiable (jamais 0 par défaut). */
  readonly globalScore: number | null;
  readonly coverage: number | null;
};

export type StoredCriterion = {
  readonly criterionId: string;
  readonly status: 'evaluated' | 'unavailable' | 'not_applicable';
  readonly score: number | null;
  readonly method: string;
  readonly justification: string | null;
  readonly evidenceIds: readonly string[];
};

export type StoredDimension = {
  readonly dimensionId: string;
  readonly weight: number;
  readonly excluded: boolean;
  readonly score: number | null;
  readonly coverage: number | null;
  readonly evaluatedCount: number;
  readonly unavailableCount: number;
  readonly notApplicableCount: number;
};

export type StoredRecommendation = {
  readonly id: string;
  readonly criterionId: string | null;
  readonly ruleId: string | null;
  readonly observation: string;
  readonly action: string;
  readonly priority: number | null;
  readonly priorityLevel: 'very_high' | 'high' | 'medium' | 'low' | null;
  readonly costFcfa: number | null;
  readonly effort: 'low' | 'medium' | 'high' | null;
  readonly kpi: string | null;
  readonly basis: string | null;
  readonly status: 'open' | 'accepted' | 'dismissed' | 'done';
};

export type StoredEvidence = {
  readonly id: string;
  readonly source: string;
  readonly provenance: string;
  readonly excerpt: string | null;
  /** Confiance 0–1 (OCR, IA), null pour les autres sources. */
  readonly confidence: number | null;
};

export type AuditDetail = AuditSummary & {
  readonly frameworkVersion: string;
  readonly scoreLevel: string | null;
  readonly coverageLevel: string | null;
  readonly reliability: number | null;
  readonly weightsSource: string | null;
  readonly engineVersion: string | null;
  readonly dimensions: readonly StoredDimension[];
  readonly criteria: readonly StoredCriterion[];
  readonly recommendations: readonly StoredRecommendation[];
  readonly evidence: readonly StoredEvidence[];
};

/** Audit d'un espace quelconque de l'utilisateur, avec le nom de l'espace (page Audits). */
export type AuditListItem = AuditSummary & {
  readonly workspaceName: string;
  readonly workspaceArchived: boolean;
};

/** Recommandation rattachée à son audit (page Conseils). */
export type AdviceItem = StoredRecommendation & {
  readonly auditId: string;
  readonly workspaceId: string;
};

/** Audits relus pour la page Audits (les plus récents ; la fiche de chaque espace garde son propre historique). */
export const AUDITS_LIST_MAX = 200;

export interface AuditRepository {
  save(payload: SaveAuditPayload): Promise<string>;
  listForWorkspace(workspaceId: string): Promise<AuditSummary[]>;
  /** Audits de tous les espaces accessibles (RLS), du plus récent au plus ancien, AUDITS_LIST_MAX au plus. */
  listAll(): Promise<AuditListItem[]>;
  /** Recommandations des audits indiqués (page Conseils), dans l'ordre de priorité. */
  listRecommendations(auditIds: readonly string[]): Promise<AdviceItem[]>;
  get(auditId: string): Promise<AuditDetail>;
  /** Suppression de l'historique avec ses résultats et ses plans (delete_audit, ADR-0025) ; false si déjà absent. */
  remove(auditId: string): Promise<boolean>;
}

type Row = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

function toSummary(row: Row): AuditSummary {
  const score = one(row.audit_scores as Row | Row[] | null);
  return {
    id: row.id as string,
    workspaceId: row.workspace_id as string,
    type: row.type as string,
    platform: (row.platform as string | null) ?? null,
    periodStart: row.period_start as string,
    periodEnd: row.period_end as string,
    status: row.status as AuditStatus,
    completedAt: (row.completed_at as string | null) ?? null,
    scoreStatus: (score?.status as string | undefined) ?? null,
    globalScore: num(score?.global_score),
    coverage: num(score?.coverage),
  };
}

const PRIORITY_ORDER = { very_high: 0, high: 1, medium: 2, low: 3 } as const;

/** Ordre d'affichage des recommandations : niveau de priorité, puis priorité calculée décroissante. */
export const byPriority = (a: StoredRecommendation, b: StoredRecommendation): number =>
  (a.priorityLevel ? PRIORITY_ORDER[a.priorityLevel] : 9) - (b.priorityLevel ? PRIORITY_ORDER[b.priorityLevel] : 9) ||
  (b.priority ?? -1) - (a.priority ?? -1);

const RECOMMENDATION_COLUMNS = 'id, criterion_id, rule_id, observation, action, priority, priority_level, cost_fcfa, effort, kpi, basis, status';

function toRecommendation(r: Row): StoredRecommendation {
  return {
    id: r.id as string,
    criterionId: (r.criterion_id as string | null) ?? null,
    ruleId: (r.rule_id as string | null) ?? null,
    observation: r.observation as string,
    action: r.action as string,
    priority: num(r.priority),
    priorityLevel: (r.priority_level as StoredRecommendation['priorityLevel']) ?? null,
    costFcfa: num(r.cost_fcfa),
    effort: (r.effort as StoredRecommendation['effort']) ?? null,
    kpi: readableKpi((r.kpi as string | null) ?? null),
    basis: (r.basis as string | null) ?? null,
    status: r.status as StoredRecommendation['status'],
  };
}

export function createSupabaseAuditRepository(client: SupabaseClient): AuditRepository {
  return {
    async save(payload) {
      const { data, error } = await client.rpc('save_core_audit', { p_audit: payload });
      if (error || typeof data !== 'string') throw classifyDataError(error);
      return data;
    },
    async remove(auditId) {
      const { data, error } = await client.rpc('delete_audit', { p_audit: auditId });
      if (error || typeof data !== 'boolean') throw classifyDataError(error);
      return data;
    },
    async listForWorkspace(workspaceId) {
      const { data, error } = await client
        .from('audits')
        .select('id, workspace_id, type, platform, period_start, period_end, status, completed_at, audit_scores(status, global_score, coverage)')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error || !data) throw classifyDataError(error);
      return (data as Row[]).map(toSummary);
    },
    async listAll() {
      const { data, error } = await client
        .from('audits')
        .select(
          'id, workspace_id, type, platform, period_start, period_end, status, completed_at, audit_scores(status, global_score, coverage), workspaces(name, status)',
        )
        .order('created_at', { ascending: false })
        .limit(AUDITS_LIST_MAX);
      if (error || !data) throw classifyDataError(error);
      return (data as Row[]).map((row) => {
        const w = one(row.workspaces as Row | Row[] | null);
        return { ...toSummary(row), workspaceName: (w?.name as string | undefined) ?? 'Espace', workspaceArchived: w?.status === 'archived' };
      });
    },
    async listRecommendations(auditIds) {
      if (auditIds.length === 0) return [];
      const { data, error } = await client
        .from('recommendations')
        .select(`${RECOMMENDATION_COLUMNS}, audit_id, workspace_id`)
        .in('audit_id', [...auditIds]);
      if (error || !data) throw classifyDataError(error);
      return (data as Row[])
        .map((r) => ({ ...toRecommendation(r), auditId: r.audit_id as string, workspaceId: r.workspace_id as string }))
        .sort(byPriority);
    },
    async get(auditId) {
      const { data, error } = await client
        .from('audits')
        .select(
          'id, workspace_id, type, platform, period_start, period_end, status, completed_at, framework_version, ' +
            'audit_scores(status, global_score, score_level, coverage, coverage_level, reliability, weights_source, engine_version), ' +
            'dimension_results(dimension_id, weight, excluded, score, coverage, evaluated_count, unavailable_count, not_applicable_count), ' +
            'criterion_results(criterion_id, status, score, method, justification, evidence_ids), ' +
            `recommendations(${RECOMMENDATION_COLUMNS}), ` +
            'audit_evidence(id, evidence_source, confidence, excerpt, audit_sources(provenance))',
        )
        .eq('id', auditId)
        .maybeSingle();
      if (error) throw classifyDataError(error);
      if (!data) throw new DataError('not_found');
      const row = data as unknown as Row;
      const score = one(row.audit_scores as Row | Row[] | null);
      return {
        ...toSummary(row),
        frameworkVersion: row.framework_version as string,
        scoreLevel: (score?.score_level as string | undefined) ?? null,
        coverageLevel: (score?.coverage_level as string | undefined) ?? null,
        reliability: num(score?.reliability),
        weightsSource: (score?.weights_source as string | undefined) ?? null,
        engineVersion: (score?.engine_version as string | undefined) ?? null,
        dimensions: ((row.dimension_results as Row[] | null) ?? []).map((d) => ({
          dimensionId: d.dimension_id as string,
          weight: Number(d.weight),
          excluded: Boolean(d.excluded),
          score: num(d.score),
          coverage: num(d.coverage),
          evaluatedCount: Number(d.evaluated_count),
          unavailableCount: Number(d.unavailable_count),
          notApplicableCount: Number(d.not_applicable_count),
        })),
        criteria: ((row.criterion_results as Row[] | null) ?? []).map((c) => ({
          criterionId: c.criterion_id as string,
          status: c.status as StoredCriterion['status'],
          score: num(c.score),
          method: c.method as string,
          justification: readableJustification((c.justification as string | null) ?? null),
          evidenceIds: (c.evidence_ids as string[] | null) ?? [],
        })),
        recommendations: withoutDuplicates(((row.recommendations as Row[] | null) ?? []).map(toRecommendation).sort(byPriority)),
        evidence: ((row.audit_evidence as Row[] | null) ?? []).map((e) => ({
          id: e.id as string,
          source: e.evidence_source as string,
          provenance: readableProvenance(((one(e.audit_sources as Row | Row[] | null)?.provenance as string | undefined) ?? '') || 'Source non décrite'),
          excerpt: (e.excerpt as string | null) ?? null,
          confidence: num(e.confidence),
        })),
      };
    },
  };
}
