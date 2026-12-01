export * from './types.ts';
export {
  DEFAULT_RULES,
  evaluateRules,
  FACT_CATALOG,
  loadFacts,
  loadRules,
  priorityLevel,
  priorityScore,
  THRESHOLD_EPSILON,
} from './engine.ts';
export { FACTS_JSON, RULES_JSON } from './data.g.ts';
