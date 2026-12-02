import { createClient } from '@supabase/supabase-js';
import { createContext, useContext, type ReactNode } from 'react';
import { createSupabaseAuthGateway, storedSessionUser } from '../auth/supabase-gateway';
import { createSupabaseAuditRepository, type AuditRepository } from '../data/audits';
import type { AuthGateway } from '../auth/types';
import type { SupabasePublicConfig } from '../config/supabase-config';
import { createSupabaseAccountRepository, type AccountRepository } from '../data/account';
import { createSupabasePlanRepository, type PlanRepository } from '../data/plans';
import { createOutboxStore, type OutboxStore } from '../offline/outbox';
import { createSupabaseProfileRepository, type ProfileRepository } from '../data/profiles';
import { createSupabaseWorkspaceDetailRepository, type WorkspaceDetailRepository } from '../data/workspace-detail';
import { createSupabaseWorkspaceRepository, type WorkspaceRepository } from '../data/workspaces';

/** Services de l'application, injectés pour pouvoir être remplacés par des doubles dans les tests. */
export type AppServices = {
  readonly auth: AuthGateway;
  readonly profiles: ProfileRepository;
  readonly workspaces: WorkspaceRepository;
  readonly workspaceDetail: WorkspaceDetailRepository;
  readonly audits: AuditRepository;
  readonly plans: PlanRepository;
  readonly account: AccountRepository;
  /** File d'attente des enregistrements faits hors connexion (sur l'appareil). */
  readonly outbox: OutboxStore;
};

export function createSupabaseServices(config: SupabasePublicConfig): AppServices {
  // Clé de stockage de la session : valeur par défaut de Supabase, rendue explicite pour relire le compte hors connexion.
  const storageKey = `sb-${new URL(config.url).hostname.split('.')[0]}-auth-token`;
  const client = createClient(config.url, config.publishableKey, {
    auth: {
      storageKey,
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      // Le code des liens reçus par e-mail est échangé explicitement par les pages de retour.
      detectSessionInUrl: false,
    },
  });
  return {
    auth: createSupabaseAuthGateway(client, {
      readStoredUser: () => {
        try {
          return storedSessionUser(globalThis.localStorage?.getItem(storageKey) ?? null);
        } catch {
          return null;
        }
      },
    }),
    profiles: createSupabaseProfileRepository(client),
    workspaces: createSupabaseWorkspaceRepository(client),
    workspaceDetail: createSupabaseWorkspaceDetailRepository(client),
    audits: createSupabaseAuditRepository(client),
    plans: createSupabasePlanRepository(client),
    account: createSupabaseAccountRepository(client),
    outbox: createOutboxStore(),
  };
}

const ServicesContext = createContext<AppServices | null>(null);

export function ServicesProvider({ services, children }: { services: AppServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (services === null) throw new Error('Services indisponibles : configuration Supabase absente');
  return services;
}
