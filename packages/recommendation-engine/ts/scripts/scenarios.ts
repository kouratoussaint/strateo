/**
 * Génère, pour chaque règle, une entrée qui la déclenche et une entrée qui ne la déclenche pas,
 * en résolvant sa condition (contraintes numériques par intervalle). Sert aux tests « une règle, deux cas ».
 */
import type { Condition, CriterionState, FactDefinition, FactValue, FrameworkInfo, RecommendationInput, Rule } from '../src/index.ts';

type Bound = { lo: number; loStrict: boolean; hi: number; hiStrict: boolean; ne: number[]; eq: number | null };
interface Draft {
  scores: Map<string, Bound>;
  statuses: Map<string, CriterionState['status']>;
  numbers: Map<string, Bound>;
  booleans: Map<string, boolean>;
  absent: Set<string>;
  present: Set<string>;
}

const newBound = (): Bound => ({ lo: -Infinity, loStrict: false, hi: Infinity, hiStrict: false, ne: [], eq: null });

function constrain(b: Bound, op: string, v: number): void {
  if (op === 'lt' && v <= b.hi) [b.hi, b.hiStrict] = [v, true];
  else if (op === 'lte' && v < b.hi) [b.hi, b.hiStrict] = [v, false];
  else if (op === 'gt' && v >= b.lo) [b.lo, b.loStrict] = [v, true];
  else if (op === 'gte' && v > b.lo) [b.lo, b.loStrict] = [v, false];
  else if (op === 'eq') b.eq = v;
  else if (op === 'neq') b.ne.push(v);
}

const NEGATE: Record<string, string> = { lt: 'gte', lte: 'gt', gt: 'lte', gte: 'lt', eq: 'neq', neq: 'eq' };

function solve(b: Bound, min: number, max: number): number {
  if (b.eq !== null) return b.eq;
  const lo = Math.max(b.lo, min);
  const hi = Math.min(b.hi, max);
  let v: number;
  if (Number.isFinite(b.lo) && Number.isFinite(b.hi)) v = (lo + hi) / 2;
  else if (Number.isFinite(b.hi)) v = b.hiStrict ? Math.max(min, hi - 1) : hi;
  else if (Number.isFinite(b.lo)) v = b.loStrict ? Math.min(max, lo + 1) : lo;
  else v = Math.min(max, Math.max(min, 1));
  while (b.ne.includes(v)) v += 0.5;
  return v;
}

function apply(c: Condition, positive: boolean, d: Draft, catalog: ReadonlyMap<string, FactDefinition>): void {
  if ('all' in c) {
    if (positive) c.all.forEach((x) => apply(x, true, d, catalog));
    else apply(c.all[0]!, false, d, catalog);
  } else if ('any' in c) {
    if (positive) apply(c.any[0]!, true, d, catalog);
    else c.any.forEach((x) => apply(x, false, d, catalog));
  } else if ('not' in c) {
    apply(c.not, !positive, d, catalog);
  } else if ('criterion' in c) {
    if ('status' in c) {
      if (positive) d.statuses.set(c.criterion, c.status);
      else d.scores.set(c.criterion, d.scores.get(c.criterion) ?? newBound());
    } else {
      const b = d.scores.get(c.criterion) ?? newBound();
      constrain(b, positive ? c.op : NEGATE[c.op]!, c.value);
      d.scores.set(c.criterion, b);
    }
  } else {
    const def = catalog.get(c.fact)!;
    if (c.op === 'absent' || c.op === 'present') {
      ((c.op === 'absent') === positive ? d.absent : d.present).add(c.fact);
    } else if (c.op === 'is_true' || c.op === 'is_false') {
      d.booleans.set(c.fact, (c.op === 'is_true') === positive);
    } else {
      const b = d.numbers.get(c.fact) ?? newBound();
      constrain(b, positive ? c.op : NEGATE[c.op]!, c.value!);
      d.numbers.set(c.fact, b);
      if (def.type !== 'number') throw new Error(`type incohérent ${c.fact}`);
    }
  }
}

export interface RuleScenario {
  readonly ruleId: string;
  readonly fires: boolean;
  readonly input: Omit<RecommendationInput, 'framework'>;
}

export function scenarioFor(rule: Rule, positive: boolean, framework: FrameworkInfo, catalog: ReadonlyMap<string, FactDefinition>): RuleScenario {
  const d: Draft = { scores: new Map(), statuses: new Map(), numbers: new Map(), booleans: new Map(), absent: new Set(), present: new Set() };
  apply(rule.when, positive, d, catalog);
  const criteria: Record<string, CriterionState> = {};
  for (const [id, b] of d.scores) criteria[id] = { status: 'evaluated', score: solve(b, 0, 100), evidenceIds: [`preuve:${id}`] };
  for (const [id, status] of d.statuses) {
    criteria[id] = status === 'evaluated' ? { status, score: 100, evidenceIds: [`preuve:${id}`] } : { status, score: null };
  }
  const facts: Record<string, FactValue> = {};
  for (const [key, b] of d.numbers) facts[key] = { value: solve(b, -1e6, 1e6), evidenceIds: [`preuve:${key}`] };
  for (const [key, v] of d.booleans) facts[key] = { value: v, evidenceIds: [`preuve:${key}`] };
  for (const key of d.present) {
    if (!(key in facts)) facts[key] = { value: catalog.get(key)!.type === 'boolean' ? true : 1, evidenceIds: [`preuve:${key}`] };
  }
  for (const key of d.absent) delete facts[key];
  const dimension = framework.dimensions.find((x) => x.criteria.some((c) => c.id === rule.criterion_id))!;
  const platform = rule.platforms?.find((p) => (framework.platform_weights[p]?.[dimension.id] ?? 0) > 0) ?? null;
  const sector = rule.sectors?.[0] ?? null;
  return { ruleId: rule.id, fires: positive, input: { platform, sector, criteria, facts } };
}
