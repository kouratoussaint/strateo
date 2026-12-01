/**
 * Contrat de réponse de l'IA (prompts/response.schema.json) : validation stricte, sans dépendance,
 * identique à Deno (Edge Function) et Node (tests). Toute réponse non conforme est rejetée.
 */

export type AiCriterionStatus = 'evaluated' | 'unavailable' | 'not_applicable';

export interface AiCriterion {
  readonly id: string;
  readonly status: AiCriterionStatus;
  readonly score: 0 | 25 | 50 | 75 | 100 | null;
  readonly evidence_ids: readonly string[];
  readonly observation: string;
  readonly justification: string;
  readonly missing: readonly string[];
}

export interface AiRecommendation {
  readonly criterion_id: string;
  readonly evidence_ids: readonly string[];
  readonly action: string;
  readonly impact: number | null;
  readonly urgency?: number | null;
  readonly ease?: number | null;
  readonly affordability?: number | null;
  readonly effort: 'low' | 'medium' | 'high' | null;
  readonly cost_fcfa: number | null;
  readonly kpi: string;
}

export interface AiResponse {
  readonly criteria: readonly AiCriterion[];
  readonly recommendations: readonly AiRecommendation[];
  readonly limitations: readonly string[];
}

export interface ContractContext {
  /** Critères demandés : l'IA ne peut répondre que sur eux. */
  readonly criteria: readonly string[];
  /** Preuves transmises : l'IA ne peut citer que celles-ci. */
  readonly evidenceIds: readonly string[];
}

export type ValidationResult = { readonly ok: true; readonly value: AiResponse } | { readonly ok: false; readonly errors: readonly string[] };

const SCORES = [0, 25, 50, 75, 100];
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valide une réponse brute (texte JSON ou objet) contre le schéma et les règles métier du contrat. */
export function validateAiResponse(raw: unknown, ctx: ContractContext): ValidationResult {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, errors: ['JSON illisible'] };
    }
  }
  const errors: string[] = [];
  const err = (m: string) => {
    if (errors.length < 50) errors.push(m);
  };
  const allowedCriteria = new Set(ctx.criteria);
  const allowedEvidence = new Set(ctx.evidenceIds);
  const exact = (o: Record<string, unknown>, required: readonly string[], optional: readonly string[], path: string) => {
    for (const k of required) if (!(k in o)) err(`${path}.${k} manquant`);
    for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) err(`${path}.${k} non autorisé`);
  };
  const str = (v: unknown, max: number, path: string, min = 0) => {
    if (typeof v !== 'string' || v.length < min || v.length > max) err(`${path} : texte de ${min} à ${max} caractères attendu`);
  };
  const strList = (v: unknown, maxItems: number, maxLen: number, path: string) => {
    if (!Array.isArray(v) || v.length > maxItems) return err(`${path} : liste de ${maxItems} éléments au plus attendue`);
    v.forEach((x, i) => str(x, maxLen, `${path}[${i}]`, 1));
  };
  const evidence = (v: unknown, path: string, min: number) => {
    if (!Array.isArray(v) || v.length < min || v.length > 20) return err(`${path} : ${min} à 20 preuves attendues`);
    if (new Set(v).size !== v.length) err(`${path} : preuves en double`);
    for (const e of v) {
      if (typeof e !== 'string' || e.length === 0 || e.length > 100) err(`${path} : identifiant de preuve invalide`);
      else if (!allowedEvidence.has(e)) err(`${path} : preuve inconnue « ${e} »`);
    }
  };
  const input = (v: unknown, path: string) => {
    if (v !== null && (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 100)) err(`${path} : entier 0–100 ou null attendu`);
  };

  if (!isObject(data)) return { ok: false, errors: ['objet JSON attendu'] };
  exact(data, ['criteria', 'recommendations', 'limitations'], [], '$');
  const seen = new Set<string>();
  if (!Array.isArray(data.criteria) || data.criteria.length > 80) err('$.criteria : liste attendue');
  else {
    data.criteria.forEach((c: unknown, i: number) => {
      const p = `$.criteria[${i}]`;
      if (!isObject(c)) return err(`${p} : objet attendu`);
      exact(c, ['id', 'status', 'score', 'evidence_ids', 'observation', 'justification', 'missing'], [], p);
      if (typeof c.id !== 'string' || !allowedCriteria.has(c.id)) err(`${p}.id : critère non demandé`);
      else if (seen.has(c.id)) err(`${p}.id : critère en double`);
      else seen.add(c.id);
      if (!['evaluated', 'unavailable', 'not_applicable'].includes(c.status as string)) err(`${p}.status invalide`);
      if (c.status === 'evaluated') {
        if (!SCORES.includes(c.score as number)) err(`${p}.score : 0, 25, 50, 75 ou 100 attendu`);
        evidence(c.evidence_ids, `${p}.evidence_ids`, 1);
      } else {
        if (c.score !== null) err(`${p}.score : null attendu hors évaluation`);
        evidence(c.evidence_ids, `${p}.evidence_ids`, 0);
      }
      str(c.observation, 500, `${p}.observation`);
      str(c.justification, 500, `${p}.justification`);
      strList(c.missing, 10, 200, `${p}.missing`);
    });
  }
  if (!Array.isArray(data.recommendations) || data.recommendations.length > 30) err('$.recommendations : liste attendue');
  else {
    data.recommendations.forEach((r: unknown, i: number) => {
      const p = `$.recommendations[${i}]`;
      if (!isObject(r)) return err(`${p} : objet attendu`);
      exact(r, ['criterion_id', 'evidence_ids', 'action', 'impact', 'effort', 'cost_fcfa', 'kpi'], ['urgency', 'ease', 'affordability'], p);
      if (typeof r.criterion_id !== 'string' || !allowedCriteria.has(r.criterion_id)) err(`${p}.criterion_id : critère non demandé`);
      evidence(r.evidence_ids, `${p}.evidence_ids`, 1);
      str(r.action, 300, `${p}.action`, 1);
      str(r.kpi, 200, `${p}.kpi`, 1);
      for (const k of ['impact', 'urgency', 'ease', 'affordability'] as const) if (k in r) input(r[k], `${p}.${k}`);
      if (![null, 'low', 'medium', 'high'].includes(r.effort as string | null)) err(`${p}.effort invalide`);
      if (r.cost_fcfa !== null && (!Number.isInteger(r.cost_fcfa) || (r.cost_fcfa as number) < 0)) err(`${p}.cost_fcfa : entier positif ou null`);
    });
  }
  strList(data.limitations, 10, 300, '$.limitations');
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: data as unknown as AiResponse };
}
