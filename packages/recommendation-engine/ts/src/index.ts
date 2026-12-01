export * from './types.ts';
export {
  DEFAULT_RULES,
  evaluateCondition,
  evaluateRules,
  type ConditionOutcome,
  FACT_CATALOG,
  loadFacts,
  loadRules,
  priorityLevel,
  priorityScore,
  THRESHOLD_EPSILON,
} from './engine.ts';
export { FACTS_JSON, RULES_JSON } from './data.g.ts';
