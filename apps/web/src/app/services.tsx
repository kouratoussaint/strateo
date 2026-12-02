import { createSupabaseSettingsRepository, type SettingsRepository } from '../data/versions';
import { createSupabaseAdminRepository, type AdminRepository } from '../data/admin';
import { createSupabaseNotificationRepository, type NotificationRepository } from '../data/notifications';
import { createSupabaseSocialSearchRepository, type SocialSearchRepository } from '../data/social-search';
import { createClient } from '@supabase/supabase-js';
import { createContext, useContext, type ReactNode } from 'react';
import { createSupabaseAuthGateway, storedSessionUser } from '../auth/supabase-gateway';
import { createSupabaseAuditRepository, type AuditRepository } from '../data/audits';
import type { AuthGateway } from '../auth/types';
import type { SupabasePublicConfig } from '../config/supabase-config';
import { browserLogoCodec, type LogoCodec } from '../brand/logo';
import { decodeImageInBrowser, type ImageDecoder } from '../lab/decode-image';
import type { OcrEngine } from '../imports/ocr';
import { tesseractOcr } from '../imports/ocr-tesseract';
import { createSupabaseAccountRepository, type AccountRepository } from '../data/account';
import { createSupabaseBrandRepository, type BrandRepository } from '../data/brand';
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
  /** Kit de marque et logo du préparateur (ADR-0033). */
  readonly brand: BrandRepository;
  /** Réduction des logos sur l'appareil (canevas du navigateur ; double en test). */
  readonly logoCodec: LogoCodec;
  /** Lecture des pixels d'une image pour l'outil visuel (canevas du navigateur ; double en test). */
  readonly imageDecoder: ImageDecoder;
  /** Lecture du texte des captures sur l'appareil (Tesseract, ADR-0044 ; double en test). */
  readonly ocr: OcrEngine;
  /** Notifications : rappels des tâches et audits synchronisés (ADR-0037). */
  readonly notifications: NotificationRepository;
  /** Administration de la plateforme, réservée aux personnes désignées (ADR-0038). */
  readonly admin: AdminRepository;
  /** Réglages publics de la plateforme : versions publiées des applications (ADR-0038). */
  readonly settings: SettingsRepository;
  /** Recherche d'un profil et lecture de ses données publiques par l'API officielle du réseau (ADR-0048). */
  readonly socialSearch: SocialSearchRepository;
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
    brand: createSupabaseBrandRepository(client),
    notifications: createSupabaseNotificationRepository(client),
    admin: createSupabaseAdminRepository(client),
    settings: createSupabaseSettingsRepository(client),
    socialSearch: createSupabaseSocialSearchRepository(client),
    logoCodec: browserLogoCodec,
    imageDecoder: decodeImageInBrowser,
    ocr: tesseractOcr,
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
