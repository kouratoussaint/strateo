import type { AuditType } from '@strateo/audit-engine';
import { Link } from 'react-router';
import { AUDIT_TYPE_LABELS } from '../../audit/draft';
import { Badge } from '../../components/ui';
import type { AuditSummary } from '../../data/audits';

const scoreFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const auditDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });
const day = (iso: string) => auditDate.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

/** Lien vers un audit enregistré : type, réseau, période et score (jamais 0 quand il n'est pas publié). */
export function AuditLink({ audit: a, workspace }: { audit: AuditSummary; workspace?: { name: string; archived: boolean } }) {
  return (
    <Link
      to={`/audits/${a.id}`}
      className="flex flex-wrap items-center justify-between gap-2 rounded-button border border-border px-4 py-3 hover:bg-background"
    >
      <span className="flex flex-col">
        <span className="font-medium text-fg">
          {AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type} · {a.platform ?? 'réseau non précisé'}
        </span>
        {workspace ? (
          <span className="text-secondary text-fg">
            {workspace.name}
            {workspace.archived ? ' (espace archivé)' : ''}
          </span>
        ) : null}
        <span className="text-secondary text-fg-muted">
          Période du {day(a.periodStart)} au {day(a.periodEnd)}
        </span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="font-semibold text-fg">{a.globalScore === null ? 'Score non publié' : `${scoreFmt.format(a.globalScore)} / 100`}</span>
        {a.scoreStatus === 'partial' ? <Badge tone="warning">Score partiel</Badge> : null}
      </span>
    </Link>
  );
}
