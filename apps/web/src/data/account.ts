import type { SupabaseClient } from '@supabase/supabase-js';
import { classifyDataError } from './profiles';

/** Phrase à saisir pour confirmer la suppression du compte (vérifiée aussi par le serveur). */
export const DELETE_ACCOUNT_CONFIRMATION = 'SUPPRIMER';

export interface AccountRepository {
  /** Supprime le compte, ses espaces et ses adhésions (delete_my_account, ADR-0027). */
  deleteAccount(confirmation: string): Promise<void>;
  /** Supprime un espace dont l'appelant est propriétaire ; confirmation par le nom exact (delete_workspace). */
  deleteWorkspace(workspaceId: string, confirmName: string): Promise<void>;
}

export function createSupabaseAccountRepository(client: SupabaseClient): AccountRepository {
  return {
    async deleteAccount(confirmation) {
      const { error } = await client.rpc('delete_my_account', { p_confirm: confirmation });
      if (error) throw classifyDataError(error);
    },
    async deleteWorkspace(workspaceId, confirmName) {
      const { error } = await client.rpc('delete_workspace', { p_workspace: workspaceId, p_confirm_name: confirmName });
      if (error) throw classifyDataError(error);
    },
  };
}
