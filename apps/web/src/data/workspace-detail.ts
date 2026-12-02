import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError, DataError } from './profiles';
import { checkProfileUrl, HANDLE_MAX, type Platform } from './social';
import { CITY_MAX, WORKSPACE_NAME_MAX, type WorkspaceType } from './workspaces';

export type MemberRole = 'owner' | 'manager' | 'collaborator' | 'viewer';

export type BusinessProfile = {
  readonly sectorId: string;
  readonly country: string;
  readonly city: string | null;
  readonly timezone: string;
  readonly description: string | null;
  readonly audience: string | null;
  readonly contactEmail: string | null;
  readonly contactPhone: string | null;
  readonly website: string | null;
};

export type ObjectiveStatus = 'active' | 'achieved' | 'abandoned';

export type Objective = {
  readonly id: string;
  readonly objective: string;
  readonly metric: string | null;
  /** null = cible non chiffrée (jamais 0 par défaut). */
  readonly target: number | null;
  readonly deadline: string | null;
  readonly status: ObjectiveStatus;
};

export type SocialAccount = {
  readonly id: string;
  readonly platform: Platform;
  readonly profileUrl: string;
  readonly handle: string | null;
};

export type WorkspaceDetail = {
  readonly id: string;
  readonly name: string;
  readonly type: WorkspaceType;
  readonly archived: boolean;
  readonly role: MemberRole | null;
  readonly profile: BusinessProfile | null;
  readonly objectives: readonly Objective[];
  readonly socialAccounts: readonly SocialAccount[];
};

/** Gestion de l'espace (propriétaire ou manager) sur un espace actif, comme private.can_manage. */
/** Saisie du travail (audits, plans, tâches) : propriétaire, manager ou collaborateur, espace actif (private.can_write). */
export const canWrite = (w: Pick<WorkspaceDetail, 'role' | 'archived'>): boolean =>
  !w.archived && (w.role === 'owner' || w.role === 'manager' || w.role === 'collaborator');

export const canManage = (w: Pick<WorkspaceDetail, 'role' | 'archived'>): boolean =>
  !w.archived && (w.role === 'owner' || w.role === 'manager');

export const DESCRIPTION_MAX = 2000;
export const AUDIENCE_MAX = 1000;
export const OBJECTIVE_MAX = 300;
export const METRIC_MAX = 120;

export type BusinessProfilePatch = Omit<BusinessProfile, never>;
export type NewObjective = { objective: string; metric: string | null; target: number | null; deadline: string | null };
export type NewSocialAccount = { platform: Platform; profileUrl: string; handle: string | null };

export interface WorkspaceDetailRepository {
  get(workspaceId: string, userId: string): Promise<WorkspaceDetail>;
  rename(workspaceId: string, name: string): Promise<void>;
  updateProfile(workspaceId: string, patch: BusinessProfilePatch): Promise<void>;
  addObjective(workspaceId: string, objective: NewObjective): Promise<void>;
  setObjectiveStatus(workspaceId: string, objectiveId: string, status: ObjectiveStatus): Promise<void>;
  deleteObjective(workspaceId: string, objectiveId: string): Promise<void>;
  addSocialAccount(workspaceId: string, account: NewSocialAccount): Promise<void>;
  deleteSocialAccount(workspaceId: string, accountId: string): Promise<void>;
  convertProspect(workspaceId: string): Promise<void>;
  setArchived(workspaceId: string, archived: boolean): Promise<void>;
}

/** Contrôles identiques aux contraintes SQL (le serveur reste juge). */
export function validateProfile(p: BusinessProfilePatch): DataError | null {
  const tooLong = (v: string | null, max: number) => v !== null && [...v].length > max;
  if (!/^[A-Z]{2}$/.test(p.country)) return new DataError('invalid');
  if (tooLong(p.city, CITY_MAX) || tooLong(p.description, DESCRIPTION_MAX) || tooLong(p.audience, AUDIENCE_MAX)) {
    return new DataError('invalid');
  }
  if (p.contactEmail !== null && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.contactEmail)) return new DataError('invalid');
  if (p.contactPhone !== null && !/^\+?[0-9 ().-]{6,30}$/.test(p.contactPhone)) return new DataError('invalid');
  if (p.website !== null && (!/^https?:\/\//i.test(p.website) || p.website.length > 500)) return new DataError('invalid');
  return null;
}

export function validateObjective(o: NewObjective): DataError | null {
  const text = o.objective.trim();
  if (text.length === 0 || [...text].length > OBJECTIVE_MAX) return new DataError('invalid');
  if (o.metric !== null && [...o.metric].length > METRIC_MAX) return new DataError('invalid');
  if (o.target !== null && (!Number.isFinite(o.target) || o.target < 0)) return new DataError('invalid');
  if (o.deadline !== null && !/^\d{4}-\d{2}-\d{2}$/.test(o.deadline)) return new DataError('invalid');
  return null;
}

type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function toDetail(row: Row, role: MemberRole | null): WorkspaceDetail {
  const bp = one(row.business_profiles as Row | Row[] | null);
  const objectives = (row.business_objectives as Row[] | null) ?? [];
  const accounts = (row.social_accounts as Row[] | null) ?? [];
  return {
    id: row.id as string,
    name: row.name as string,
    type: row.type as WorkspaceType,
    archived: row.status === 'archived',
    role,
    profile: bp
      ? {
          sectorId: (bp.sector_id as string) ?? 'general',
          country: (bp.country as string) ?? 'BF',
          city: str(bp.city),
          timezone: (bp.timezone as string) ?? 'Africa/Ouagadougou',
          description: str(bp.description),
          audience: str(bp.audience),
          contactEmail: str(bp.contact_email),
          contactPhone: str(bp.contact_phone),
          website: str(bp.website),
        }
      : null,
    objectives: objectives
      .map((o) => ({
        id: o.id as string,
        objective: o.objective as string,
        metric: str(o.metric),
        // numeric PostgreSQL : renvoyé en nombre ou en texte ; absent = N/D, jamais 0.
        target: o.target === null || o.target === undefined ? null : Number(o.target),
        deadline: str(o.deadline),
        status: o.status as ObjectiveStatus,
        created: (o.created_at as string) ?? '',
      }))
      .sort((a, b) => a.created.localeCompare(b.created))
      .map((o): Objective => ({ id: o.id, objective: o.objective, metric: o.metric, target: o.target, deadline: o.deadline, status: o.status })),
    socialAccounts: accounts
      .filter((a) => a.status !== 'archived')
      .map((a) => ({ id: a.id as string, platform: a.platform as Platform, profileUrl: a.profile_url as string, handle: str(a.handle) })),
  };
}

const nonEmpty = (v: string | null): string | null => (v === null || v.trim() === '' ? null : v.trim());

export function createSupabaseWorkspaceDetailRepository(client: SupabaseClient): WorkspaceDetailRepository {
  const check = (error: unknown) => {
    if (error) throw classifyDataError(error as { code?: string; message?: string });
  };
  return {
    async get(workspaceId, userId) {
      const { data, error } = await client
        .from('workspaces')
        .select(
          'id, name, type, status, business_profiles(*), business_objectives(id, objective, metric, target, deadline, status, created_at), social_accounts(id, platform, profile_url, handle, status)',
        )
        .eq('id', workspaceId)
        .maybeSingle();
      if (error) throw classifyDataError(error);
      if (!data) throw new DataError('not_found');
      const member = await client
        .from('workspace_members')
        .select('role')
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .eq('status', 'active')
        .maybeSingle();
      if (member.error) throw classifyDataError(member.error);
      return toDetail(data as Row, (member.data?.role as MemberRole | undefined) ?? null);
    },
    async rename(workspaceId, name) {
      const value = name.trim();
      if (value.length === 0 || [...value].length > WORKSPACE_NAME_MAX) throw new DataError('invalid');
      const { error } = await client.from('workspaces').update({ name: value }).eq('id', workspaceId);
      check(error);
    },
    async updateProfile(workspaceId, p) {
      const patch: BusinessProfilePatch = {
        ...p,
        city: nonEmpty(p.city),
        description: nonEmpty(p.description),
        audience: nonEmpty(p.audience),
        contactEmail: nonEmpty(p.contactEmail),
        contactPhone: nonEmpty(p.contactPhone),
        website: nonEmpty(p.website),
      };
      const invalid = validateProfile(patch);
      if (invalid) throw invalid;
      const { error } = await client.from('business_profiles').upsert(
        {
          workspace_id: workspaceId,
          sector_id: patch.sectorId,
          country: patch.country,
          city: patch.city,
          timezone: patch.timezone,
          description: patch.description,
          audience: patch.audience,
          contact_email: patch.contactEmail,
          contact_phone: patch.contactPhone,
          website: patch.website,
        },
        { onConflict: 'workspace_id' },
      );
      check(error);
    },
    async addObjective(workspaceId, o) {
      const value = { ...o, objective: o.objective.trim(), metric: nonEmpty(o.metric) };
      const invalid = validateObjective(value);
      if (invalid) throw invalid;
      const { error } = await client.from('business_objectives').insert({
        workspace_id: workspaceId,
        objective: value.objective,
        metric: value.metric,
        target: value.target,
        deadline: value.deadline,
      });
      check(error);
    },
    async setObjectiveStatus(workspaceId, objectiveId, status) {
      const { error } = await client.from('business_objectives').update({ status }).eq('id', objectiveId).eq('workspace_id', workspaceId);
      check(error);
    },
    async deleteObjective(workspaceId, objectiveId) {
      const { error } = await client.from('business_objectives').delete().eq('id', objectiveId).eq('workspace_id', workspaceId);
      check(error);
    },
    async addSocialAccount(workspaceId, a) {
      const url = checkProfileUrl(a.platform, a.profileUrl);
      if (!url.ok) throw new DataError('invalid');
      const handle = nonEmpty(a.handle);
      if (handle !== null && [...handle].length > HANDLE_MAX) throw new DataError('invalid');
      const { error } = await client
        .from('social_accounts')
        .insert({ workspace_id: workspaceId, platform: a.platform, profile_url: url.url, handle });
      check(error);
    },
    async deleteSocialAccount(workspaceId, accountId) {
      const { error } = await client.from('social_accounts').delete().eq('id', accountId).eq('workspace_id', workspaceId);
      check(error);
    },
    async convertProspect(workspaceId) {
      const { error } = await client.rpc('convert_prospect_to_client', { p_workspace: workspaceId });
      check(error);
    },
    async setArchived(workspaceId, archived) {
      const { error } = await client.rpc('set_workspace_archived', { p_workspace: workspaceId, p_archived: archived });
      check(error);
    },
  };
}
