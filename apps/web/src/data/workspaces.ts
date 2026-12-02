import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError, DataError } from './profiles';

export type WorkspaceType = 'business' | 'creator' | 'client' | 'prospect';

export const WORKSPACE_TYPE_LABELS: Readonly<Record<WorkspaceType, string>> = {
  business: 'Entreprise',
  creator: 'Créateur',
  client: 'Client',
  prospect: 'Prospect',
};

export type WorkspaceSummary = {
  readonly id: string;
  readonly name: string;
  readonly type: WorkspaceType;
  readonly archived: boolean;
  readonly sectorId: string | null;
  readonly country: string | null;
  readonly city: string | null;
};

export type Sector = { readonly id: string; readonly label: string };

export type SetupWorkspaceInput = {
  /** Identifiant choisi par le client : une nouvelle tentative renvoie le même espace (idempotence). */
  readonly id: string;
  readonly name: string;
  readonly type: WorkspaceType;
  readonly sectorId: string;
  readonly country: string;
  readonly city: string | null;
  readonly timezone: string;
};

export const WORKSPACE_NAME_MAX = 120;
export const CITY_MAX = 120;

export interface WorkspaceRepository {
  /** Espaces dont l'utilisateur est membre (la RLS filtre côté serveur). */
  listMine(): Promise<WorkspaceSummary[]>;
  setup(input: SetupWorkspaceInput): Promise<string>;
  sectors(): Promise<Sector[]>;
}

type BusinessProfileRow = { sector_id: string | null; country: string | null; city: string | null };
type WorkspaceRow = {
  id: string;
  name: string;
  type: WorkspaceType;
  status: 'active' | 'archived';
  business_profiles: BusinessProfileRow | BusinessProfileRow[] | null;
};

function toSummary(row: WorkspaceRow): WorkspaceSummary {
  const bp = Array.isArray(row.business_profiles) ? (row.business_profiles[0] ?? null) : row.business_profiles;
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    archived: row.status === 'archived',
    sectorId: bp?.sector_id ?? null,
    country: bp?.country ?? null,
    city: bp?.city ?? null,
  };
}

/** Contrôles identiques à ceux de la fonction SQL setup_workspace (le serveur reste juge). */
export function validateSetup(input: SetupWorkspaceInput): DataError | null {
  const name = input.name.trim();
  if (name.length === 0 || [...name].length > WORKSPACE_NAME_MAX) return new DataError('invalid');
  if (!/^[A-Z]{2}$/.test(input.country)) return new DataError('invalid');
  if (input.city !== null && [...input.city.trim()].length > CITY_MAX) return new DataError('invalid');
  return null;
}

export function createSupabaseWorkspaceRepository(client: SupabaseClient): WorkspaceRepository {
  return {
    async listMine() {
      const { data, error } = await client
        .from('workspaces')
        .select('id, name, type, status, business_profiles(sector_id, country, city)')
        .order('created_at', { ascending: true });
      if (error || !data) throw classifyDataError(error);
      return (data as unknown as WorkspaceRow[]).map(toSummary);
    },
    async setup(input) {
      const invalid = validateSetup(input);
      if (invalid) throw invalid;
      const { data, error } = await client.rpc('setup_workspace', {
        p_id: input.id,
        p_name: input.name.trim(),
        p_type: input.type,
        p_sector: input.sectorId,
        p_country: input.country,
        p_city: input.city?.trim() || null,
        p_timezone: input.timezone,
      });
      if (error || typeof data !== 'string') throw classifyDataError(error);
      return data;
    },
    async sectors() {
      const { data, error } = await client.from('sectors').select('id, label').order('position', { ascending: true });
      if (error || !data) throw classifyDataError(error);
      return data as Sector[];
    },
  };
}
