import {
  computeScore,
  formatReliabilityFr,
  formatScoreFr,
  validateInputs,
  type EvidenceSource,
  type ScoreResult,
} from '@strateo/score-engine';
import { RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { Alert, Button, Card, CardDescription, CardTitle, ScoreGauge } from '../../components/ui';
import { buildCriteria, type CriteriaEntries, type CriterionEntry } from '../../lab/criteria';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { CRITERION_CHOICES, EVIDENCE_SOURCES, SCORE_STATUS_LABELS, type CriterionChoice } from '../../lab/labels';
import { dimensionLabel, FRAMEWORK } from '../../lab/referentiel';
import { CompactInput, SelectField } from './controls';

const ISSUE_LABELS: Readonly<Record<string, string>> = {
  SCORE_REQUIRED: 'note à saisir',
  SCORE_OUT_OF_RANGE: 'la note doit être comprise entre 0 et 100',
};

const METHOD_LABELS: Readonly<Record<string, string>> = { algorithmic: 'algorithmique', hybrid: 'hybride', ai: 'IA' };

const criterionLabels = new Map(FRAMEWORK.dimensions.flatMap((d) => d.criteria.map((c) => [c.id, c.label] as const)));

function DimensionTable({ result }: { result: ScoreResult }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-secondary">
        <caption className="pb-2 text-left font-medium text-fg">Détail par dimension</caption>
        <thead>
          <tr className="text-left text-fg-muted">
            <th scope="col" className="py-2 font-medium">Dimension</th>
            <th scope="col" className="py-2 font-medium">Poids appliqué</th>
            <th scope="col" className="py-2 font-medium">Score</th>
            <th scope="col" className="py-2 font-medium">Couverture</th>
            <th scope="col" className="py-2 font-medium">Évalués · N/D · N/A</th>
          </tr>
        </thead>
        <tbody>
          {result.dimensions.map((d) => (
            <tr key={d.id} className="border-t border-border">
              <th scope="row" className="py-2 text-left font-medium text-fg">
                {dimensionLabel(d.id)}
              </th>
              <td className="py-2">{d.excluded ? 'Exclue (poids 0)' : formatNumber(d.weight)}</td>
              <td className="py-2 font-semibold">{d.score === null ? 'N/D' : formatScoreFr(d.score)}</td>
              <td className="py-2">{formatWithUnit(d.coverage, 'percent')}</td>
              <td className="py-2">
                {d.evaluatedCount} · {d.unavailableCount} · {d.notApplicableCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Stratéo Score : critères saisis à la main, preuves de la source choisie, poids de la plateforme. */
export function ScoreLab({
  platform,
  entries,
  onEntryChange,
  onReset,
  source,
  onSourceChange,
}: {
  platform: string | null;
  entries: CriteriaEntries;
  onEntryChange: (criterionId: string, entry: CriterionEntry) => void;
  onReset: () => void;
  source: EvidenceSource;
  onSourceChange: (s: EvidenceSource) => void;
}) {
  const built = useMemo(() => buildCriteria(FRAMEWORK, entries, source), [entries, source]);
  const issues = useMemo(() => validateInputs(FRAMEWORK, built.scoreInputs, { platform }), [built, platform]);
  const result = useMemo(
    () => (issues.length === 0 ? computeScore(FRAMEWORK, built.scoreInputs, { platform }) : null),
    [issues, built, platform],
  );
  const filled = built.scoreInputs.length;

  return (
    <>
      <Card className="flex flex-col gap-4">
        <CardTitle>Résultat</CardTitle>
        <CardDescription>
          Recalculé à chaque saisie. Un critère « Hors audit » compte comme N/D pour le score. Poids :{' '}
          {platform === null ? 'généraux' : `plateforme ${platform}`}. Référentiel {FRAMEWORK.version}.
        </CardDescription>
        {issues.length > 0 ? (
          <Alert tone="warning" title="Saisie à compléter">
            <ul className="list-disc pl-5">
              {issues.map((i, n) => (
                <li key={n}>
                  {i.criterionId ? `${criterionLabels.get(i.criterionId) ?? i.criterionId} (${i.criterionId}) : ` : ''}
                  {built.parseErrors[i.criterionId ?? ''] ?? ISSUE_LABELS[i.code] ?? i.message}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}
        {result ? (
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <ScoreGauge
              score={result.globalScore}
              coverage={result.coverage}
              status={result.status}
              reliability={result.reliability}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="font-semibold text-fg">{SCORE_STATUS_LABELS[result.status]}</p>
              <p className="text-secondary text-fg-muted">
                {result.evaluatedCount} évalué{result.evaluatedCount > 1 ? 's' : ''} · {result.unavailableCount} N/D · {result.notApplicableCount} N/A · fiabilité
                indicative {result.reliability === null ? 'N/D' : formatReliabilityFr(result.reliability)}
              </p>
              <DimensionTable result={result} />
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>Critères</CardTitle>
            <CardDescription>
              {filled} critère{filled > 1 ? 's' : ''} sur 80 renseigné{filled > 1 ? 's' : ''}. Notes de 0 à 100.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <SelectField
              label="Source des preuves"
              value={source}
              onChange={(e) => onSourceChange(e.target.value as EvidenceSource)}
              options={EVIDENCE_SOURCES}
            />
            <Button variant="secondary" onClick={onReset} disabled={filled === 0} icon={<RotateCcw aria-hidden className="size-5" />}>
              Tout effacer
            </Button>
          </div>
        </div>
        {FRAMEWORK.dimensions.map((d) => {
          const count = d.criteria.filter((c) => (entries[c.id]?.choice ?? 'out') !== 'out').length;
          return (
            <details key={d.id} className="rounded-button border border-border p-3">
              <summary className="cursor-pointer font-medium">
                {dimensionLabel(d.id)} — {count}/{d.criteria.length} renseignés · poids {d.weight}
              </summary>
              <ul className="flex flex-col pt-2">
                {d.criteria.map((c) => {
                  const entry = entries[c.id] ?? { choice: 'out' as CriterionChoice, raw: '' };
                  return (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
                      <div className="flex min-w-48 flex-1 flex-col">
                        <span className="text-fg">{c.label}</span>
                        <span className="text-secondary text-fg-muted">
                          {c.id} · poids {c.weight} · {METHOD_LABELS[c.method] ?? c.method}
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <SelectField
                          compact
                          hideLabel
                          label={`Statut : ${c.label}`}
                          value={entry.choice}
                          options={CRITERION_CHOICES}
                          onChange={(e) => onEntryChange(c.id, { ...entry, choice: e.target.value as CriterionChoice })}
                        />
                        <CompactInput
                          label={`Note sur 100 : ${c.label}`}
                          value={entry.choice === 'evaluated' ? entry.raw : ''}
                          disabled={entry.choice !== 'evaluated'}
                          error={entry.choice === 'evaluated' ? (built.parseErrors[c.id] ?? null) : null}
                          suffix="/100"
                          onChange={(raw) => onEntryChange(c.id, { ...entry, raw })}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </Card>
    </>
  );
}
