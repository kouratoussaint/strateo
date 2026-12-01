import { FACTS_JSON, RULES_JSON } from './data.g.ts';
import {
  RecommendationInputError,
  type Condition,
  type CriterionState,
  type FactDefinition,
  type FactValue,
  type FrameworkInfo,
  type Override,
  type PriorityInputs,
  type PriorityLevel,
  type Reason,
  type Recommendation,
  type RecommendationInput,
  type RecommendationResult,
  type Rule,
  type RuleSet,
} from './types.ts';

export const THRESHOLD_EPSILON = 1e-9;
const NUMERIC_OPS = ['lt', 'lte', 'gt', 'gte', 'eq', 'neq'];
const FACT_OPS = [...NUMERIC_OPS, 'is_true', 'is_false', 'present', 'absent'];
const STATUSES = ['evaluated', 'unavailable', 'not_applicable'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const fail = (message: string): never => {
  throw new RecommendationInputError(message);
};

function checkCondition(c: unknown, ruleId: string): void {
  if (!isObject(c)) fail(`${ruleId} : condition invalide`);
  const o = c as Record<string, unknown>;
  if ('all' in o || 'any' in o) {
    const list = (o.all ?? o.any) as unknown;
    if (!Array.isArray(list) || list.length < 2) fail(`${ruleId} : all/any exige au moins deux conditions`);
    for (const x of list as unknown[]) checkCondition(x, ruleId);
  } else if ('not' in o) {
    checkCondition(o.not, ruleId);
  } else if ('criterion' in o) {
    if (typeof o.criterion !== 'string') fail(`${ruleId} : critère invalide`);
    if ('status' in o) {
      if (!STATUSES.includes(o.status as string)) fail(`${ruleId} : statut invalide`);
    } else if (!NUMERIC_OPS.includes(o.op as string) || typeof o.value !== 'number') {
      fail(`${ruleId} : comparaison de note invalide`);
    }
  } else if ('fact' in o) {
    if (typeof o.fact !== 'string' || !FACT_OPS.includes(o.op as string)) fail(`${ruleId} : condition de fait invalide`);
    if (NUMERIC_OPS.includes(o.op as string) !== (typeof o.value === 'number')) fail(`${ruleId} : valeur de fait invalide`);
  } else {
    fail(`${ruleId} : condition inconnue`);
  }
}

/** Charge et vérifie un jeu de règles (JSON). Une règle mal formée est rejetée, jamais ignorée. */
export function loadRules(json: string): RuleSet {
  const data = JSON.parse(json) as unknown;
  if (!isObject(data) || !Array.isArray(data.rules)) fail('jeu de règles invalide');
  const set = data as unknown as RuleSet;
  const ids = new Set<string>();
  for (const r of set.rules) {
    if (!/^REC_\d{3}$/.test(r.id) || ids.has(r.id)) fail(`identifiant de règle invalide ou en double : ${r.id}`);
    ids.add(r.id);
    checkCondition(r.when, r.id);
    for (const k of ['impact', 'urgency', 'ease', 'affordability'] as const) {
      const v = r.priority?.[k];
      if (!Number.isInteger(v) || v < 0 || v > 100) fail(`${r.id} : entrée de priorité ${k} invalide`);
    }
  }
  return set;
}

export function loadFacts(json: string): ReadonlyMap<string, FactDefinition> {
  const data = JSON.parse(json) as { facts: FactDefinition[] };
  return new Map(data.facts.map((f) => [f.key, f]));
}

export const DEFAULT_RULES: RuleSet = loadRules(RULES_JSON);
export const FACT_CATALOG: ReadonlyMap<string, FactDefinition> = loadFacts(FACTS_JSON);

/** Priorité = 0,4 impact + 0,3 urgence + 0,2 facilité + 0,1 accessibilité financière (04-score.md). */
export function priorityScore(p: PriorityInputs): number {
  return 0.4 * p.impact + 0.3 * p.urgency + 0.2 * p.ease + 0.1 * p.affordability;
}

export function priorityLevel(priority: number): PriorityLevel {
  if (priority >= 80 - THRESHOLD_EPSILON) return 'very_high';
  if (priority >= 60 - THRESHOLD_EPSILON) return 'high';
  if (priority >= 40 - THRESHOLD_EPSILON) return 'medium';
  return 'low';
}

function compare(actual: number, op: string, threshold: number): boolean {
  switch (op) {
    case 'lt':
      return actual < threshold - THRESHOLD_EPSILON;
    case 'lte':
      return actual <= threshold + THRESHOLD_EPSILON;
    case 'gt':
      return actual > threshold + THRESHOLD_EPSILON;
    case 'gte':
      return actual >= threshold - THRESHOLD_EPSILON;
    case 'eq':
      return Math.abs(actual - threshold) <= THRESHOLD_EPSILON;
    default:
      return Math.abs(actual - threshold) > THRESHOLD_EPSILON;
  }
}

interface Context {
  readonly criteria: Readonly<Record<string, CriterionState>>;
  readonly facts: Readonly<Record<string, FactValue>>;
  readonly labels: ReadonlyMap<string, string>;
  readonly catalog: ReadonlyMap<string, FactDefinition>;
}

interface Outcome {
  readonly ok: boolean;
  readonly reasons: Reason[];
  readonly evidence: string[];
}

/** Évalue toutes les branches (pas de court-circuit) : justification et preuves déterministes. */
function evaluate(c: Condition, ctx: Context): Outcome {
  if ('all' in c || 'any' in c) {
    const parts = ('all' in c ? c.all : c.any).map((x) => evaluate(x, ctx));
    const ok = 'all' in c ? parts.every((p) => p.ok) : parts.some((p) => p.ok);
    const kept = parts.filter((p) => p.ok);
    return { ok, reasons: ok ? kept.flatMap((p) => p.reasons) : [], evidence: ok ? kept.flatMap((p) => p.evidence) : [] };
  }
  if ('not' in c) {
    return { ok: !evaluate(c.not, ctx).ok, reasons: [], evidence: [] };
  }
  if ('criterion' in c) {
    const state = ctx.criteria[c.criterion];
    const label = ctx.labels.get(c.criterion) ?? c.criterion;
    const evidence = [...(state?.evidenceIds ?? [])];
    if ('status' in c) {
      // Critère absent de l'entrée = hors du périmètre de l'audit : aucune condition de statut n'est vraie.
      const actual = state?.status ?? null;
      const ok = actual === c.status;
      return {
        ok,
        reasons: ok ? [{ kind: 'criterion_status', subject: c.criterion, label, op: 'is', threshold: c.status, actual, unit: 'none' }] : [],
        evidence: ok ? evidence : [],
      };
    }
    const ok = state !== undefined && state.status === 'evaluated' && state.score !== null && compare(state.score, c.op, c.value);
    return {
      ok,
      reasons: ok ? [{ kind: 'criterion_score', subject: c.criterion, label, op: c.op, threshold: c.value, actual: state!.score, unit: 'score' }] : [],
      evidence: ok ? evidence : [],
    };
  }
  const def = ctx.catalog.get(c.fact);
  const fv = ctx.facts[c.fact];
  let ok: boolean;
  switch (c.op) {
    case 'absent':
      ok = fv === undefined;
      break;
    case 'present':
      ok = fv !== undefined;
      break;
    case 'is_true':
      ok = fv !== undefined && fv.value === true;
      break;
    case 'is_false':
      ok = fv !== undefined && fv.value === false;
      break;
    default:
      ok = fv !== undefined && typeof fv.value === 'number' && compare(fv.value, c.op, c.value!);
  }
  return {
    ok,
    reasons: ok
      ? [
          {
            kind: 'fact',
            subject: c.fact,
            label: def?.description ?? c.fact,
            op: c.op,
            threshold: c.value ?? null,
            actual: fv?.value ?? null,
            unit: def?.unit ?? 'none',
          },
        ]
      : [],
    evidence: ok ? [...(fv?.evidenceIds ?? [])] : [],
  };
}

export interface ConditionOutcome {
  readonly ok: boolean;
  readonly reasons: readonly Reason[];
  /** Preuves des feuilles satisfaites, sans doublon, dans l'ordre d'évaluation. */
  readonly evidenceIds: readonly string[];
}

/** Évalue une condition (même grammaire que les règles) sur des critères et des faits. */
export function evaluateCondition(
  condition: Condition,
  input: {
    readonly criteria?: Readonly<Record<string, CriterionState>>;
    readonly facts?: Readonly<Record<string, FactValue>>;
    readonly labels?: ReadonlyMap<string, string>;
  },
  catalog: ReadonlyMap<string, FactDefinition> = FACT_CATALOG,
): ConditionOutcome {
  const o = evaluate(condition, { criteria: input.criteria ?? {}, facts: input.facts ?? {}, labels: input.labels ?? new Map(), catalog });
  return { ok: o.ok, reasons: o.reasons, evidenceIds: [...new Set(o.evidence)] };
}

function checkInput(input: RecommendationInput, criterionIds: ReadonlySet<string>, catalog: ReadonlyMap<string, FactDefinition>): void {
  for (const [id, s] of Object.entries(input.criteria)) {
    if (!criterionIds.has(id)) fail(`critère inconnu : ${id}`);
    if (!STATUSES.includes(s.status)) fail(`${id} : statut invalide`);
    if (s.status === 'evaluated') {
      if (typeof s.score !== 'number' || !Number.isFinite(s.score) || s.score < 0 || s.score > 100) fail(`${id} : note hors de 0–100`);
    } else if (s.score !== null) {
      fail(`${id} : une note N/D ou N/A doit être nulle`);
    }
  }
  for (const [key, f] of Object.entries(input.facts)) {
    const def = catalog.get(key);
    if (def === undefined) fail(`fait inconnu : ${key}`);
    const ok = def!.type === 'boolean' ? typeof f.value === 'boolean' : typeof f.value === 'number' && Number.isFinite(f.value);
    if (!ok) fail(`${key} : valeur de type ${def!.type} attendue`);
  }
}

const OVERRIDE_RANK: Readonly<Record<string, number>> = { confidentiality: 0, critical: 1 };

/**
 * Applique les règles : filtres de plateforme, de secteur et de dimension exclue, critère N/A ignoré,
 * condition évaluée, preuve exigée, priorité calculée. Résultat trié (dérogations, priorité, identifiant).
 */
export function evaluateRules(input: RecommendationInput, rules: RuleSet = DEFAULT_RULES, catalog = FACT_CATALOG): RecommendationResult {
  const dimensionOf = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const d of input.framework.dimensions) {
    for (const c of d.criteria) {
      dimensionOf.set(c.id, d.id);
      labels.set(c.id, c.label);
    }
  }
  checkInput(input, new Set(dimensionOf.keys()), catalog);
  const platform = input.platform ?? null;
  const sector = input.sector ?? null;
  const weights = platform === null ? null : input.framework.platform_weights[platform];
  if (platform !== null && weights === undefined) fail(`plateforme inconnue : ${platform}`);
  const dimensionWeight = (id: string): number =>
    weights?.[id] ?? input.framework.dimensions.find((d) => d.id === id)!.weight;
  const ctx: Context = { criteria: input.criteria, facts: input.facts, labels, catalog };

  const recommendations: Recommendation[] = [];
  const suppressed: { ruleId: string; reason: 'no_evidence' }[] = [];
  for (const rule of rules.rules) {
    const dimensionId = dimensionOf.get(rule.criterion_id);
    if (dimensionId === undefined) fail(`${rule.id} : critère inconnu ${rule.criterion_id}`);
    if (dimensionWeight(dimensionId!) === 0) continue;
    if (platform !== null && rule.platforms !== undefined && !rule.platforms.includes(platform)) continue;
    if (sector !== null && sector !== 'general' && rule.sectors !== undefined && !rule.sectors.includes(sector)) continue;
    if (sector !== null && rule.exclude_sectors?.includes(sector)) continue;
    if (input.criteria[rule.criterion_id]?.status === 'not_applicable') continue;
    const outcome = evaluate(rule.when, ctx);
    if (!outcome.ok) continue;
    const evidenceIds = [...new Set(outcome.evidence)];
    if (rule.requires_evidence && evidenceIds.length === 0) {
      suppressed.push({ ruleId: rule.id, reason: 'no_evidence' });
      continue;
    }
    recommendations.push(toRecommendation(rule, dimensionId!, evidenceIds, outcome.reasons));
  }
  recommendations.sort((a, b) => {
    const ra = a.override === null ? 2 : OVERRIDE_RANK[a.override]!;
    const rb = b.override === null ? 2 : OVERRIDE_RANK[b.override]!;
    if (ra !== rb) return ra - rb;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0;
  });
  return { rulesVersion: rules.version, recommendations, suppressed };
}

function toRecommendation(rule: Rule, dimensionId: string, evidenceIds: string[], reasons: Reason[]): Recommendation {
  const priority = priorityScore(rule.priority);
  const override: Override | null = rule.override ?? null;
  return {
    ruleId: rule.id,
    criterionId: rule.criterion_id,
    dimensionId,
    title: rule.title,
    action: rule.action,
    kpi: rule.kpi,
    example: rule.example ?? null,
    basis: rule.basis,
    evidenceIds,
    impact: rule.priority.impact,
    urgency: rule.priority.urgency,
    ease: rule.priority.ease,
    affordability: rule.priority.affordability,
    priority,
    priorityLevel: override === null ? priorityLevel(priority) : 'very_high',
    override,
    effort: rule.effort,
    costFcfa: rule.cost_fcfa,
    reasons,
  };
}
