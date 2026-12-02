import { ClipboardList, House, Lightbulb, ShieldCheck, UserRound, Users, Wrench, type LucideIcon } from 'lucide-react';
import type { AccountMode } from '../data/profiles';

export type NavItem = { readonly to: string; readonly label: string; readonly icon: LucideIcon; readonly end?: boolean };

export const managesClients = (mode: AccountMode | null | undefined): boolean => mode === 'smm' || mode === 'agency';

/**
 * Entrées de navigation selon le mode (docs/specifications/05-ux-design.md) : Accueil, Audits, Conseils, Outils,
 * Profil pour une entreprise ou un créateur ; Accueil, Clients, Audits, Conseils, Profil en mode SMM ou agence, où les
 * outils restent accessibles depuis l'accueil (« outils et rapports accessibles depuis les modules »).
 */
export function navItems(mode: AccountMode | null | undefined, admin = false): readonly NavItem[] {
  const clients = managesClients(mode);
  return [
    { to: '/', label: 'Accueil', icon: House, end: true },
    ...(clients ? [{ to: '/clients', label: 'Clients', icon: Users }] : []),
    { to: '/audits', label: 'Audits', icon: ClipboardList },
    { to: '/conseils', label: 'Conseils', icon: Lightbulb },
    ...(clients ? [] : [{ to: '/outils', label: 'Outils', icon: Wrench }]),
    // Administration (ADR-0038) : seulement pour les comptes désignés par le propriétaire.
    ...(admin ? [{ to: '/admin', label: 'Administration', icon: ShieldCheck }] : []),
    { to: '/profil', label: 'Profil', icon: UserRound },
  ];
}
