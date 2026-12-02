import { House, UserRound, Users, type LucideIcon } from 'lucide-react';
import type { AccountMode } from '../data/profiles';

export type NavItem = { readonly to: string; readonly label: string; readonly icon: LucideIcon; readonly end?: boolean };

export const managesClients = (mode: AccountMode | null | undefined): boolean => mode === 'smm' || mode === 'agency';

/**
 * Entrées de navigation selon le mode (docs/specifications/05-ux-design.md). Seuls les modules livrés et
 * testés y figurent : Audits, Conseils et Outils seront ajoutés avec leurs modules.
 */
export function navItems(mode: AccountMode | null | undefined): readonly NavItem[] {
  return [
    { to: '/', label: 'Accueil', icon: House, end: true },
    ...(managesClients(mode) ? [{ to: '/clients', label: 'Clients', icon: Users }] : []),
    { to: '/profil', label: 'Profil', icon: UserRound },
  ];
}
