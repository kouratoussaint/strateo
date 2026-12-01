/**
 * Passerelle IA (ADR-0006, ADR-0016) : logique pure, dépendances injectées (base, fournisseur, horloge),
 * testée sous Node et exécutée dans l'Edge Function ai-gateway sous Deno.
 */
import { validateAiResponse, type AiResponse } from './contract.ts';
import { buildPrompt, cacheKey, PROMPT_VERSION } from './prompt.ts';
import { callModel, isConfigured, ProviderError, type Fetch, type ModelConfig, type ProviderSecrets } from './providers.ts';
import { minimizeRequest, type AnalysisRequest } from './request.ts';

export interface GatewayConfig {
  /** AI_ENABLED (défaut false). */
  readonly aiEnabled: boolean;
  /** AI_ALLOW_DATA_REUSE_PROVIDERS (défaut false) : autorise les fournisseurs qui réutilisent les données. */
  readonly allowDataReuseProviders: boolean;
  /** AI_DAILY_LIMIT : plafond global quotidien (défaut 0 = aucune requête). */
  readonly globalDailyLimit: number;
  readonly workspaceDailyLimit: number;
  readonly userDailyLimit: number;
  readonly secrets: ProviderSecrets;
  readonly cacheDays: number;
  readonly maxAttempts: number;
}

export type Outcome = 'success' | 'cache_hit' | 'quota_exceeded' | 'consent_missing' | 'invalid_output' | 'error' | 'timeout';

export type CoreReason =
  | 'ai_disabled'
  | 'no_model'
  | 'provider_not_configured'
  | 'consent_missing'
  | 'data_reuse_not_allowed'
  | 'quota_exceeded'
  | 'invalid_output'
  | 'provider_error';

export type GatewayResponse =
  | {
      readonly mode: 'ai';
      readonly cached: boolean;
      readonly provider: string;
      readonly model: string;
      readonly promptVersion: string;
      readonly result: AiResponse;
    }
  | { readonly mode: 'core'; readonly reason: CoreReason };

export interface GatewayDeps {
  isMember(workspaceId: string): Promise<boolean>;
  flagEnabled(key: string): Promise<boolean>;
  enabledModel(): Promise<ModelConfig | null>;
  hasConsent(workspaceId: string, purpose: 'ai_processing' | 'ai_provider_data_reuse'): Promise<boolean>;
  cacheGet(workspaceId: string, hash: string, provider: string, model: string, version: string): Promise<unknown | null>;
  cachePut(workspaceId: string, hash: string, provider: string, model: string, version: string, result: AiResponse, expiresAt: Date): Promise<void>;
  consumeQuota(scope: 'global' | 'workspace' | 'user', workspaceId: string, userId: string, provider: string, limit: number): Promise<boolean>;
  log(entry: { workspaceId: string; userId: string; provider: string; model: string; outcome: Outcome; inputUnits: number | null; outputUnits: number | null }): Promise<void>;
  fetch: Fetch;
  now(): Date;
}

export class AccessDenied extends Error {
  constructor() {
    super('accès refusé à cet espace');
    this.name = 'AccessDenied';
  }
}

/**
 * Traite une demande d'analyse IA. Tout refus ou échec renvoie le mode Core (dégradé, toujours disponible) :
 * l'application continue avec le moteur déterministe, sans note inventée.
 */
export async function handleAnalysis(userId: string, request: AnalysisRequest, config: GatewayConfig, deps: GatewayDeps): Promise<GatewayResponse> {
  if (!(await deps.isMember(request.workspaceId))) throw new AccessDenied();
  if (!config.aiEnabled || !(await deps.flagEnabled('ai.generative'))) return { mode: 'core', reason: 'ai_disabled' };
  const model = await deps.enabledModel();
  if (model === null || !model.enabled) return { mode: 'core', reason: 'no_model' };
  if (!isConfigured(model, config.secrets)) return { mode: 'core', reason: 'provider_not_configured' };

  const log = (outcome: Outcome, inputUnits: number | null = null, outputUnits: number | null = null) =>
    deps.log({ workspaceId: request.workspaceId, userId, provider: model.provider, model: model.model, outcome, inputUnits, outputUnits });

  if (!(await deps.hasConsent(request.workspaceId, 'ai_processing'))) {
    await log('consent_missing');
    return { mode: 'core', reason: 'consent_missing' };
  }
  if (model.reuses_customer_data) {
    const reuse = config.allowDataReuseProviders && (await deps.hasConsent(request.workspaceId, 'ai_provider_data_reuse'));
    if (!reuse) {
      await log('consent_missing');
      return { mode: 'core', reason: 'data_reuse_not_allowed' };
    }
  }

  const minimized = minimizeRequest(request);
  const hash = await cacheKey(minimized, model.provider, model.model);
  const ctx = { criteria: minimized.criteria.map((c) => c.id), evidenceIds: minimized.evidence.map((e) => e.id) };
  const cached = await deps.cacheGet(request.workspaceId, hash, model.provider, model.model, PROMPT_VERSION);
  if (cached !== null) {
    const check = validateAiResponse(cached, ctx);
    if (check.ok) {
      await log('cache_hit');
      return { mode: 'ai', cached: true, provider: model.provider, model: model.model, promptVersion: PROMPT_VERSION, result: check.value };
    }
  }

  // Quotas atomiques : utilisateur, espace, puis global (plafond = minimum du réglage et du modèle).
  const globalLimit = Math.min(config.globalDailyLimit, model.daily_limit);
  for (const [scope, limit] of [
    ['user', config.userDailyLimit],
    ['workspace', config.workspaceDailyLimit],
    ['global', globalLimit],
  ] as const) {
    if (limit <= 0 || !(await deps.consumeQuota(scope, request.workspaceId, userId, model.provider, limit))) {
      await log('quota_exceeded');
      return { mode: 'core', reason: 'quota_exceeded' };
    }
  }

  const prompt = buildPrompt(minimized);
  let lastOutcome: Outcome = 'error';
  for (let attempt = 1; attempt <= Math.max(1, config.maxAttempts); attempt++) {
    try {
      const reply = await callModel(model, prompt, config.secrets, deps.fetch);
      const check = validateAiResponse(reply.text, ctx);
      if (check.ok) {
        const expires = new Date(deps.now().getTime() + config.cacheDays * 86_400_000);
        await deps.cachePut(request.workspaceId, hash, model.provider, model.model, PROMPT_VERSION, check.value, expires);
        await log('success', reply.inputUnits, reply.outputUnits);
        return { mode: 'ai', cached: false, provider: model.provider, model: model.model, promptVersion: PROMPT_VERSION, result: check.value };
      }
      lastOutcome = 'invalid_output';
    } catch (e) {
      lastOutcome = e instanceof ProviderError && e.kind === 'timeout' ? 'timeout' : 'error';
      if (!(e instanceof ProviderError) || !e.retryable) break;
    }
  }
  await log(lastOutcome);
  return { mode: 'core', reason: lastOutcome === 'invalid_output' ? 'invalid_output' : 'provider_error' };
}

/** Lecture de la configuration depuis l'environnement (valeurs sûres par défaut : IA désactivée). */
export function configFromEnv(get: (name: string) => string | undefined): GatewayConfig {
  const int = (name: string, fallback: number) => {
    const v = Number.parseInt(get(name) ?? '', 10);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  };
  return {
    aiEnabled: get('AI_ENABLED') === 'true',
    allowDataReuseProviders: get('AI_ALLOW_DATA_REUSE_PROVIDERS') === 'true',
    globalDailyLimit: int('AI_DAILY_LIMIT', 0),
    workspaceDailyLimit: int('AI_WORKSPACE_DAILY_LIMIT', 20),
    userDailyLimit: int('AI_USER_DAILY_LIMIT', 20),
    secrets: { geminiApiKey: get('GEMINI_API_KEY') ?? null, ollamaBaseUrl: get('OLLAMA_BASE_URL') ?? null },
    cacheDays: int('AI_CACHE_DAYS', 30),
    maxAttempts: Math.min(3, Math.max(1, int('AI_MAX_ATTEMPTS', 2))),
  };
}
