import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError, DataError } from './profiles';

/** Vue d'ensemble de l'administration (ADR-0038) : comptages et réglages, jamais d'identité ni de contenu. */
export type AdminOverview = {
  readonly generatedAt: string;
  readonly users: { readonly total: number; readonly new30d: number };
  readonly workspaces: { readonly active: number; readonly archived: number; readonly byType: Readonly<Record<string, number>> };
  readonly audits: { readonly total: number; readonly last30d: number; readonly unfinished: number };
  readonly plans: { readonly active: number; readonly tasksOpen: number; readonly tasksDone: number };
  readonly ai: {
    readonly models: readonly AiModelSetting[];
    readonly usageToday: readonly { readonly provider: string; readonly used: number; readonly limit: number }[];
    readonly outcomes30d: Readonly<Record<string, number>>;
  };
  readonly errors: {
    readonly ai30d: number;
    readonly deletionsFailed: number;
    readonly deletionsPending: number;
    readonly security30d: Readonly<Record<string, number>>;
  };
  readonly versions: {
    readonly settings: AppVersions;
    readonly engines30d: readonly { readonly engineVersion: string; readonly frameworkVersion: string; readonly audits: number }[];
  };
  readonly flags: readonly FeatureFlag[];
};

export type AiModelSetting = {
  readonly id: string;
  readonly provider: string;
  readonly model: string;
  readonly enabled: boolean;
  readonly dailyLimit: number;
  readonly reusesCustomerData: boolean;
  readonly notes: string | null;
};

export type FeatureFlag = { readonly key: string; readonly enabled: boolean; readonly description: string; readonly updatedAt: string };

export const VERSION_KEYS = ['android_min', 'android_latest', 'web_min'] as const;
export type VersionKey = (typeof VERSION_KEYS)[number];
export type AppVersions = Partial<Readonly<Record<VersionKey, string>>>;

/** Quota quotidien d'un modèle : entier de 0 (aucun appel) à 100 000 (même borne que le serveur). */
export const AI_DAILY_LIMIT_MAX = 100_000;
export const VERSION_PATTERN = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

export interface AdminRepository {
  /** Entrée « Administration » affichée seulement pour les personnes désignées par le propriétaire. */
  isAdmin(): Promise<boolean>;
  overview(): Promise<AdminOverview>;
  setFeatureFlag(key: string, enabled: boolean): Promise<void>;
  setAiModel(id: string, enabled: boolean, dailyLimit: number): Promise<void>;
  /** Valeur vide = version retirée. */
  setVersions(versions: AppVersions): Promise<void>;
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const counts = (v: unknown): Record<string, number> => Object.fromEntries(Object.entries(obj(v)).map(([k, n]) => [k, num(n)]));

/** Lecture défensive de la réponse du serveur (champ absent ou mal typé : 0 ou vide, jamais une exception). */
export function overviewFromJson(raw: unknown): AdminOverview {
  const o = obj(raw);
  const users = obj(o.users);
  const ws = obj(o.workspaces);
  const audits = obj(o.audits);
  const plans = obj(o.plans);
  const ai = obj(o.ai);
  const errors = obj(o.errors);
  const versions = obj(o.versions);
  const settings = obj(versions.settings);
  return {
    generatedAt: str(o.generated_at),
    users: { total: num(users.total), new30d: num(users.new_30d) },
    workspaces: { active: num(ws.active), archived: num(ws.archived), byType: counts(ws.by_type) },
    audits: { total: num(audits.total), last30d: num(audits.last_30d), unfinished: num(audits.unfinished) },
    plans: { active: num(plans.active), tasksOpen: num(plans.tasks_open), tasksDone: num(plans.tasks_done) },
    ai: {
      models: arr(ai.models).map((m) => {
        const r = obj(m);
        return {
          id: str(r.id),
          provider: str(r.provider),
          model: str(r.model),
          enabled: r.enabled === true,
          dailyLimit: num(r.daily_limit),
          reusesCustomerData: r.reuses_customer_data === true,
          notes: typeof r.notes === 'string' ? r.notes : null,
        };
      }),
      usageToday: arr(ai.usage_today).map((u) => {
        const r = obj(u);
        return { provider: str(r.provider), used: num(r.used), limit: num(r.limit) };
      }),
      outcomes30d: counts(ai.outcomes_30d),
    },
    errors: {
      ai30d: num(errors.ai_30d),
      deletionsFailed: num(errors.deletions_failed),
      deletionsPending: num(errors.deletions_pending),
      security30d: counts(errors.security_30d),
    },
    versions: {
      settings: Object.fromEntries(VERSION_KEYS.filter((k) => typeof settings[k] === 'string').map((k) => [k, settings[k] as string])),
      engines30d: arr(versions.engines_30d).map((e) => {
        const r = obj(e);
        return { engineVersion: str(r.engine_version), frameworkVersion: str(r.framework_version), audits: num(r.audits) };
      }),
    },
    flags: arr(o.flags).map((f) => {
      const r = obj(f);
      return { key: str(r.key), enabled: r.enabled === true, description: str(r.description), updatedAt: str(r.updated_at) };
    }),
  };
}

export function createSupabaseAdminRepository(client: SupabaseClient): AdminRepository {
  const call = async (fn: string, args?: Record<string, unknown>) => {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw classifyDataError(error);
    return data as unknown;
  };
  return {
    async isAdmin() {
      return (await call('is_platform_admin')) === true;
    },
    async overview() {
      return overviewFromJson(await call('admin_overview'));
    },
    async setFeatureFlag(key, enabled) {
      await call('admin_set_feature_flag', { p_key: key, p_enabled: enabled });
    },
    async setAiModel(id, enabled, dailyLimit) {
      if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > AI_DAILY_LIMIT_MAX) throw new DataError('invalid');
      await call('admin_set_ai_model', { p_id: id, p_enabled: enabled, p_daily_limit: dailyLimit });
    },
    async setVersions(versions) {
      for (const v of Object.values(versions)) if (v !== undefined && !VERSION_PATTERN.test(v)) throw new DataError('invalid');
      await call('admin_set_versions', { p_versions: Object.fromEntries(VERSION_KEYS.map((k) => [k, versions[k] ?? null])) });
    },
  };
}
