import type { AppServices } from '../app/services';
import type { AuthUser } from '../auth/types';

export const EXPORT_FORMAT = 'strateo-export';
export const EXPORT_VERSION = 1;

/**
 * Export de toutes les données accessibles au compte (portabilité) : profil et logo des rapports, espaces, fiches,
 * kits de marque, objectifs, profils sociaux, audits avec leurs résultats et preuves, plans d'action. Lu avec les
 * mêmes droits que l'application (RLS).
 */
export async function collectExport(services: AppServices, user: AuthUser, now: Date) {
  const profile = await services.profiles.get(user.id);
  const reportLogo = await services.brand.myLogo(user.id);
  const summaries = await services.workspaces.listMine();
  const workspaces = [];
  for (const s of summaries) {
    const detail = await services.workspaceDetail.get(s.id, user.id);
    const brandKit = await services.brand.kit(s.id);
    const audits = [];
    for (const a of await services.audits.listForWorkspace(s.id)) {
      const audit = await services.audits.get(a.id);
      const plan = await services.plans.forAudit(a.id);
      audits.push({ ...audit, plan });
    }
    workspaces.push({ ...detail, brandKit, audits });
  }
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    generatedAt: now.toISOString(),
    account: { id: user.id, email: user.email, displayName: profile.displayName, accountMode: profile.accountMode, reportLogo },
    workspaces,
    notes: [
      'Les valeurs null correspondent à des données non disponibles (N/D), jamais à 0.',
      'Les fichiers importés ne sont pas conservés par Stratéo : seuls leur nom et leur empreinte figurent dans les sources des audits.',
      'Les logos (kit de marque, logo de vos rapports) figurent en PNG encodé en base64, avec leur empreinte SHA-256.',
    ],
  };
}

/** Nom du fichier d'export daté. */
export const exportFileName = (now: Date) => `strateo-donnees-${now.toISOString().slice(0, 10)}.json`;

/** Téléchargement d'un fichier JSON généré sur l'appareil. */
export function downloadJson(data: unknown, fileName: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
