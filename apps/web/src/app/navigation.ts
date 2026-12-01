import { House, UserRound, type LucideIcon } from 'lucide-react';

export type NavItem = { readonly to: string; readonly label: string; readonly icon: LucideIcon; readonly end?: boolean };

/**
 * Entrées de navigation. Seuls les modules livrés et testés y figurent : les entrées Audits, Clients,
 * Conseils et Outils (docs/specifications/05-ux-design.md) seront ajoutées avec leurs modules.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Accueil', icon: House, end: true },
  { to: '/profil', label: 'Profil', icon: UserRound },
];
