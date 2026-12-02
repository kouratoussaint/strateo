import { House, ShieldCheck, UserRound, Users, Wrench, type LucideIcon } from 'lucide-react';
import type { AccountMode } from '../data/profiles';

export type NavItem = { readonly to: string; readonly label: string; readonly icon: LucideIcon; readonly end?: boolean };

export const managesClients = (mode: AccountMode | null | undefined): boolean => mode === 'smm' || mode === 'agency';

/**
 * Entrées de navigation selon le mode (docs/specifications/05-ux-design.md). Seuls les modules livrés et
 * testés y figurent : Audits et Conseils seront ajoutés avec leurs modules. En mode SMM ou agence, les outils sont
 * accessibles depuis l'accueil (« outils et rapports accessibles depuis les modules »).
 */
export function navItems(mode: AccountMode | null | undefined, admin = false): readonly NavItem[] {
  return [
    { to: '/', label: 'Accueil', icon: House, end: true },
    ...(managesClients(mode) ? [{ to: '/clients', label: 'Clients', icon: Users }] : [{ to: '/outils', label: 'Outils', icon: Wrench }]),
    // Administration (ADR-0038) : seulement pour les comptes désignés par le propriétaire.
    ...(admin ? [{ to: '/admin', label: 'Administration', icon: ShieldCheck }] : []),
    { to: '/profil', label: 'Profil', icon: UserRound },
  ];
}
