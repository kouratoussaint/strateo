import { describe, expect, it } from 'vitest';
import { AccessDenied, configFromEnv, handleAnalysis, type GatewayConfig, type GatewayDeps } from '../../../../supabase/functions/_shared/ai/gateway.ts';
import type { ModelConfig } from '../../../../supabase/functions/_shared/ai/providers.ts';
import { REQUEST } from './request.test.ts';

const VALID = JSON.stringify({
  criteria: [{ id: 'PROFILE_004', status: 'evaluated', score: 75, evidence_ids: ['bio'], observation: 'Activité claire', justification: 'Service et ville cités', missing: [] }],
  recommendations: [],
  limitations: [],
});
const GEMINI: ModelConfig = { id: 'gemini-flash', provider: 'gemini', model: 'modele-gratuit', enabled: true, reuses_customer_data: false, daily_limit: 100 };
const CONFIG: GatewayConfig = {
  aiEnabled: true,
  allowDataReuseProviders: false,
  globalDailyLimit: 50,
  workspaceDailyLimit: 10,
  userDailyLimit: 10,
  secrets: { geminiApiKey: 'cle-de-test' },
  cacheDays: 30,
  maxAttempts: 2,
};

function gemini(text: string, status = 200): Response {
  const body = { candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 40 } };
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function setup(over: Partial<GatewayDeps> & { replies?: (() => Response | Promise<Response>)[]; model?: ModelConfig | null; consents?: string[] } = {}) {
  const calls = { fetch: [] as { url: string; init: RequestInit }[], logs: [] as string[], quotas: [] as string[], cachePut: [] as Date[] };
  const replies = [...(over.replies ?? [() => gemini(VALID)])];
  const deps: GatewayDeps = {
    isMember: async () => true,
    flagEnabled: async () => true,
    enabledModel: async () => (over.model === undefined ? GEMINI : over.model),
    hasConsent: async (_w, p) => (over.consents ?? ['ai_processing']).includes(p),
    cacheGet: async () => null,
    cachePut: async (_w, _h, _p, _m, _v, _r, expires) => {
      calls.cachePut.push(expires);
    },
    consumeQuota: async (scope) => {
      calls.quotas.push(scope);
      return true;
    },
    log: async (e) => {
      calls.logs.push(e.outcome);
    },
    fetch: async (url, init) => {
      calls.fetch.push({ url, init });
      const next = replies.shift();
      if (next === undefined) throw new Error('appel inattendu');
      return next();
    },
    now: () => new Date('2026-12-01T12:00:00Z'),
    ...over,
  };
  return { deps, calls };
}

describe('passerelle IA', () => {
  it('succès : réponse validée, mise en cache 30 jours, clé en en-tête, données minimisées', async () => {
    const { deps, calls } = setup();
    const r = await handleAnalysis('u1', REQUEST, CONFIG, deps);
    expect(r.mode).toBe('ai');
    expect(r.mode === 'ai' && r.result.criteria[0]!.score).toBe(75);
    expect(calls.quotas).toEqual(['user', 'workspace', 'global']);
    expect(calls.logs).toEqual(['success']);
    expect(calls.cachePut[0]!.toISOString()).toBe('2026-12-31T12:00:00.000Z');
    const { url, init } = calls.fetch[0]!;
    expect(url).not.toContain('cle-de-test');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('cle-de-test');
    expect(String(init.body)).not.toContain('70 12 34 56');
    expect(String(init.body)).not.toContain('awa@exemple.bf');
  });

  it('IA désactivée par défaut (configuration ou interrupteur) : mode Core, aucun appel', async () => {
    const { deps, calls } = setup();
    expect(await handleAnalysis('u1', REQUEST, configFromEnv(() => undefined), deps)).toEqual({ mode: 'core', reason: 'ai_disabled' });
    const off = setup({ flagEnabled: async () => false });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, off.deps)).toEqual({ mode: 'core', reason: 'ai_disabled' });
    expect(calls.fetch).toHaveLength(0);
  });

  it('accès refusé hors de l’espace', async () => {
    const { deps } = setup({ isMember: async () => false });
    await expect(handleAnalysis('u1', REQUEST, CONFIG, deps)).rejects.toBeInstanceOf(AccessDenied);
  });

  it('aucun modèle, fournisseur non configuré', async () => {
    expect(await handleAnalysis('u1', REQUEST, CONFIG, setup({ model: null }).deps)).toEqual({ mode: 'core', reason: 'no_model' });
    expect(await handleAnalysis('u1', REQUEST, { ...CONFIG, secrets: {} }, setup().deps)).toEqual({ mode: 'core', reason: 'provider_not_configured' });
    const ollama: ModelConfig = { ...GEMINI, provider: 'ollama' };
    const http = { ...CONFIG, secrets: { ollamaBaseUrl: 'http://192.168.1.10:11434' } };
    expect(await handleAnalysis('u1', REQUEST, http, setup({ model: ollama }).deps)).toEqual({ mode: 'core', reason: 'provider_not_configured' });
  });

  it('consentement absent : aucun envoi', async () => {
    const { deps, calls } = setup({ consents: [] });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, deps)).toEqual({ mode: 'core', reason: 'consent_missing' });
    expect(calls.fetch).toHaveLength(0);
    expect(calls.logs).toEqual(['consent_missing']);
  });

  it('fournisseur réutilisant les données : bloqué sans autorisation globale ET consentement dédié', async () => {
    const reuse = { ...GEMINI, reuses_customer_data: true };
    const both = ['ai_processing', 'ai_provider_data_reuse'];
    expect(await handleAnalysis('u1', REQUEST, CONFIG, setup({ model: reuse, consents: both }).deps)).toEqual({ mode: 'core', reason: 'data_reuse_not_allowed' });
    const allowed = { ...CONFIG, allowDataReuseProviders: true };
    expect(await handleAnalysis('u1', REQUEST, allowed, setup({ model: reuse }).deps)).toEqual({ mode: 'core', reason: 'data_reuse_not_allowed' });
    expect((await handleAnalysis('u1', REQUEST, allowed, setup({ model: reuse, consents: both }).deps)).mode).toBe('ai');
  });

  it('quotas : limite nulle ou épuisée → mode Core, jamais de dépassement', async () => {
    const zero = setup();
    expect(await handleAnalysis('u1', REQUEST, { ...CONFIG, globalDailyLimit: 0 }, zero.deps)).toEqual({ mode: 'core', reason: 'quota_exceeded' });
    expect(zero.calls.fetch).toHaveLength(0);
    const full = setup({ consumeQuota: async (scope) => scope !== 'workspace' });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, full.deps)).toEqual({ mode: 'core', reason: 'quota_exceeded' });
    expect(full.calls.logs).toEqual(['quota_exceeded']);
  });

  it('cache : réponse servie sans appel ni consommation de quota', async () => {
    const { deps, calls } = setup({ cacheGet: async () => JSON.parse(VALID) as unknown });
    const r = await handleAnalysis('u1', REQUEST, CONFIG, deps);
    expect(r.mode === 'ai' && r.cached).toBe(true);
    expect(calls.fetch).toHaveLength(0);
    expect(calls.quotas).toHaveLength(0);
    expect(calls.logs).toEqual(['cache_hit']);
  });

  it('sortie non conforme (score global inventé) : une nouvelle tentative puis mode Core', async () => {
    const bad = JSON.stringify({ ...JSON.parse(VALID), global_score: 82 });
    const { deps, calls } = setup({ replies: [() => gemini(bad), () => gemini(bad)] });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, deps)).toEqual({ mode: 'core', reason: 'invalid_output' });
    expect(calls.fetch).toHaveLength(2);
    expect(calls.logs).toEqual(['invalid_output']);
    expect(calls.cachePut).toHaveLength(0);
  });

  it('erreur serveur puis succès ; quota du fournisseur (429) sans nouvelle tentative', async () => {
    const retry = setup({ replies: [() => gemini('', 503), () => gemini(VALID)] });
    expect((await handleAnalysis('u1', REQUEST, CONFIG, retry.deps)).mode).toBe('ai');
    expect(retry.calls.fetch).toHaveLength(2);
    const limited = setup({ replies: [() => gemini('', 429)] });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, limited.deps)).toEqual({ mode: 'core', reason: 'provider_error' });
    expect(limited.calls.fetch).toHaveLength(1);
  });

  it('délai dépassé : journalisé comme tel', async () => {
    const abort = () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const { deps, calls } = setup({ replies: [abort, abort] });
    expect(await handleAnalysis('u1', REQUEST, CONFIG, deps)).toEqual({ mode: 'core', reason: 'provider_error' });
    expect(calls.logs).toEqual(['timeout']);
  });

  it('Ollama : machine autorisée en HTTPS, sortie JSON imposée', async () => {
    const ollama: ModelConfig = { ...GEMINI, provider: 'ollama', model: 'modele-local' };
    const reply = () => new Response(JSON.stringify({ message: { content: VALID }, prompt_eval_count: 10, eval_count: 5 }));
    const { deps, calls } = setup({ model: ollama, replies: [reply] });
    const r = await handleAnalysis('u1', REQUEST, { ...CONFIG, secrets: { ollamaBaseUrl: 'https://ia.exemple.bf/' } }, deps);
    expect(r.mode).toBe('ai');
    expect(calls.fetch[0]!.url).toBe('https://ia.exemple.bf/api/chat');
    expect(JSON.parse(String(calls.fetch[0]!.init.body)).format).toBe('json');
  });

  it('configuration par défaut sûre', () => {
    const c = configFromEnv(() => undefined);
    expect(c.aiEnabled).toBe(false);
    expect(c.allowDataReuseProviders).toBe(false);
    expect(c.globalDailyLimit).toBe(0);
    expect(c.maxAttempts).toBe(2);
    expect(configFromEnv((n) => ({ AI_MAX_ATTEMPTS: '9', AI_DAILY_LIMIT: '-3' })[n]).maxAttempts).toBe(3);
  });
});
