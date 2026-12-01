/** Adaptateurs de fournisseurs d'IA (fetch standard : Deno et Node). Aucun basculement vers un service payant. */
import type { Prompt } from './prompt.ts';

export type Provider = 'gemini' | 'ollama';

export interface ModelConfig {
  readonly id: string;
  readonly provider: Provider;
  readonly model: string;
  readonly enabled: boolean;
  readonly reuses_customer_data: boolean;
  readonly daily_limit: number;
}

export interface ProviderSecrets {
  readonly geminiApiKey?: string | null;
  /** URL de base d'Ollama sur une machine autorisée, en HTTPS (ex. https://ia.exemple.bf). */
  readonly ollamaBaseUrl?: string | null;
}

export interface ProviderReply {
  readonly text: string;
  readonly inputUnits: number | null;
  readonly outputUnits: number | null;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly kind: 'timeout' | 'http' | 'network' | 'format' = 'http',
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export type Fetch = (input: string, init: RequestInit) => Promise<Response>;

export function isConfigured(model: ModelConfig, secrets: ProviderSecrets): boolean {
  if (model.provider === 'gemini') return typeof secrets.geminiApiKey === 'string' && secrets.geminiApiKey.length > 0;
  return typeof secrets.ollamaBaseUrl === 'string' && /^https:\/\/[^\s/]+/.test(secrets.ollamaBaseUrl);
}

async function post(fetchFn: Fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller.signal });
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    throw new ProviderError(aborted ? 'délai dépassé' : 'réseau indisponible', true, aborted ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    // 429 (quota du fournisseur) : jamais de nouvelle tentative ni de bascule vers une offre payante.
    throw new ProviderError(`réponse HTTP ${res.status}`, res.status >= 500, 'http');
  }
  try {
    return await res.json();
  } catch {
    throw new ProviderError('réponse illisible', true, 'format');
  }
}

/** Appelle le modèle configuré et renvoie le texte JSON produit (validé ensuite par le contrat). */
export async function callModel(
  model: ModelConfig,
  prompt: Prompt,
  secrets: ProviderSecrets,
  fetchFn: Fetch,
  timeoutMs = 30_000,
): Promise<ProviderReply> {
  if (model.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.model)}:generateContent`;
    const data = (await post(
      fetchFn,
      url,
      { 'x-goog-api-key': secrets.geminiApiKey ?? '' },
      {
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      },
      timeoutMs,
    )) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (text.length === 0) throw new ProviderError('réponse vide', true, 'format');
    return { text, inputUnits: data.usageMetadata?.promptTokenCount ?? null, outputUnits: data.usageMetadata?.candidatesTokenCount ?? null };
  }
  const base = (secrets.ollamaBaseUrl ?? '').replace(/\/+$/, '');
  const data = (await post(
    fetchFn,
    `${base}/api/chat`,
    {},
    {
      model: model.model,
      stream: false,
      format: 'json',
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
    },
    timeoutMs,
  )) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
  const text = data.message?.content ?? '';
  if (text.length === 0) throw new ProviderError('réponse vide', true, 'format');
  return { text, inputUnits: data.prompt_eval_count ?? null, outputUnits: data.eval_count ?? null };
}
