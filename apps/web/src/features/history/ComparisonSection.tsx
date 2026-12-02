import { formatScoreFr } from '@strateo/score-engine';
import { useMemo, useState } from 'react';
import { compare, earlierAudits, INCOMPLETE, ISSUE_LABELS } from '../../audit/compare';
import { AUDIT_TYPE_LABELS } from '../../audit/draft';
import { criterionLabel } from '../../audit/framework';
import { Alert, Card, LoadingState, SelectField } from '../../components/ui';
import type { AuditDetail, AuditSummary } from '../../data/audits';
import { dataErrorMessage } from '../../data/messages';
import { useAudit, useWorkspaceAudits } from '../../data/useAudits';
import type { AuditType } from '@strateo/audit-engine';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });
const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
const signed = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

export const auditOptionLabel = (s: AuditSummary) =>
  `${AUDIT_TYPE_LABELS[s.type as AuditType] ?? s.type} · ${s.platform ?? 'réseau non précisé'} · ${fmtDate(s.periodStart)} – ${fmtDate(s.periodEnd)}`;

const score = (v: number | null) => (v === null ? 'N/D' : `${formatScoreFr(v)} / 100`);
const change = (v: number) => (v === 0 ? 'inchangé' : `${signed.format(v)} point${Math.abs(v) >= 2 ? 's' : ''}`);

function Result({ reference, current }: { reference: AuditDetail; current: AuditDetail }) {
  const result = useMemo(() => compare(reference, current), [reference, current]);
  if (result === INCOMPLETE) {
    return (
      <Alert tone="warning" title="Comparaison impossible">
        Les données enregistrées d’un des deux audits sont incomplètes.
      </Alert>
    );
  }
  if (!result.comparable) {
    return (
      <Alert tone="warning" title="Ces audits ne sont pas comparables">
        <ul className="list-disc pl-5">
          {result.issues.map((i) => (
            <li key={i}>{ISSUE_LABELS[i]}</li>
          ))}
        </ul>
      </Alert>
    );
  }
  const before = result.previous?.globalScore ?? null;
  const after = result.current?.globalScore ?? null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg">
        Comparaison sur {result.commonCriteria.length} critère{result.commonCriteria.length > 1 ? 's' : ''} évalué
        {result.commonCriteria.length > 1 ? 's' : ''} dans les deux audits.
      </p>
      {result.recomputedOnIntersection ? (
        <Alert tone="info" title="Scores recalculés sur les critères communs">
          Ils peuvent différer des scores affichés pour chaque audit : seuls les critères évalués dans les deux audits sont comparés.
        </Alert>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-fg-muted">Audit comparé</dt>
        <dd className="text-fg">{score(before)}</dd>
        <dt className="text-fg-muted">Cet audit</dt>
        <dd className="text-fg">{score(after)}</dd>
        <dt className="text-fg-muted">Évolution</dt>
        <dd className="font-semibold text-fg">
          {result.delta === null ? 'N/D : au moins un des deux scores n’est pas publiable sur les critères communs.' : change(result.delta)}
        </dd>
      </dl>
      <table className="w-full text-left">
        <caption className="sr-only">Évolution par critère commun</caption>
        <thead>
          <tr className="border-b border-border text-secondary text-fg-muted">
            <th scope="col" className="py-2 font-medium">Critère</th>
            <th scope="col" className="py-2 font-medium">Audit comparé</th>
            <th scope="col" className="py-2 font-medium">Cet audit</th>
            <th scope="col" className="py-2 font-medium">Écart</th>
          </tr>
        </thead>
        <tbody>
          {result.changes.map((c) => (
            <tr key={c.criterionId} className="border-b border-border">
              <th scope="row" className="py-2 font-normal text-fg">{criterionLabel(c.criterionId)}</th>
              <td className="py-2 text-fg">{score(c.before)}</td>
              <td className="py-2 text-fg">{score(c.after)}</td>
              <td className="py-2 text-fg">{change(c.change)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Reference({ id, current }: { id: string; current: AuditDetail }) {
  const reference = useAudit(id);
  if (reference.isPending) return <LoadingState label="Chargement de l’audit comparé…" />;
  if (reference.isLoadingError) {
    return (
      <Alert tone="danger" title="Audit comparé indisponible">
        {dataErrorMessage(reference.error)}
      </Alert>
    );
  }
  return <Result reference={reference.data} current={current} />;
}

/** Historique : évolution par rapport à un audit antérieur de l'espace, seulement si les deux sont comparables. */
export function ComparisonSection({ audit }: { audit: AuditDetail }) {
  const list = useWorkspaceAudits(audit.workspaceId);
  const candidates = useMemo(() => (list.data ? earlierAudits(list.data, audit) : []), [list.data, audit]);
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = chosen ?? candidates[0]?.id ?? null;
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">Évolution</h2>
      {list.isPending ? <LoadingState label="Chargement de l’historique…" /> : null}
      {list.isLoadingError ? (
        <Alert tone="danger" title="Historique indisponible">
          {dataErrorMessage(list.error)}
        </Alert>
      ) : null}
      {list.data && candidates.length === 0 ? (
        <p className="text-fg-muted">
          Aucun audit antérieur dans cet espace. Réalisez un nouvel audit sur une période de même durée pour mesurer l’évolution.
        </p>
      ) : null}
      {candidates.length > 0 && selected ? (
        <>
          <div className="max-w-xl">
            <SelectField
              label="Audit comparé"
              value={selected}
              onChange={(e) => setChosen(e.target.value)}
              options={candidates.map((c) => ({ value: c.id, label: auditOptionLabel(c) }))}
            />
          </div>
          <Reference key={selected} id={selected} current={audit} />
        </>
      ) : null}
    </Card>
  );
}
