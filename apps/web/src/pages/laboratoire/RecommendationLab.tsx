import {
  DEFAULT_RULES,
  evaluateRules,
  FACT_CATALOG,
  RecommendationInputError,
  type CriterionState,
  type FactDefinition,
  type Reason,
  type Recommendation,
} from '@strateo/recommendation-engine';
import { Download, Eraser } from 'lucide-react';
import { useMemo } from 'react';
import { Alert, Badge, Button, Card, CardDescription, CardTitle, EmptyState } from '../../components/ui';
import { buildFacts, type DerivedFact, type FactEntries, type FactEntry } from '../../lab/facts';
import { formatFcfa, formatWithUnit, UNIT_SUFFIX } from '../../lab/format';
import {
  BASIS_LABELS,
  EFFORT_LABELS,
  FACT_SOURCE_LABELS,
  OP_LABELS,
  OVERRIDE_LABELS,
  PRIORITY_LABELS,
  PRIORITY_TONES,
  STATUS_LABELS,
} from '../../lab/labels';
import { dimensionLabel, FRAMEWORK } from '../../lab/referentiel';
import { CompactInput, SelectField } from './controls';

const ORIGIN_BADGES: Readonly<Record<string, string>> = { texte: 'Texte', image: 'Image', statistiques: 'Statistiques' };
const BOOLEAN_OPTIONS = [
  { value: '', label: 'N/D' },
  { value: 'true', label: 'Oui' },
  { value: 'false', label: 'Non' },
] as const;

/** Faits regroupés par dimension (préfixe de la clé), dans l'ordre du référentiel. */
const FACT_GROUPS: readonly { readonly dimension: string; readonly facts: readonly FactDefinition[] }[] = FRAMEWORK.dimensions.map(
  (d) => ({ dimension: d.id, facts: [...FACT_CATALOG.values()].filter((f) => f.key.split('.')[0] === d.id) }),
);

function describeReason(r: Reason): string {
  if (r.kind === 'criterion_status') {
    return `${r.label} (${r.subject}) : statut ${STATUS_LABELS[r.threshold as keyof typeof STATUS_LABELS] ?? r.threshold}`;
  }
  const actual = typeof r.actual === 'number' || typeof r.actual === 'boolean' ? formatWithUnit(r.actual, r.unit) : 'N/D';
  if (r.op === 'is_true' || r.op === 'is_false') return `${r.label} : ${actual}`;
  if (r.op === 'present') return `${r.label} : renseigné (${actual})`;
  if (r.op === 'absent') return `${r.label} : non renseigné`;
  const threshold = typeof r.threshold === 'number' ? formatWithUnit(r.threshold, r.unit) : String(r.threshold);
  return `${r.label} : ${actual} (condition ${OP_LABELS[r.op] ?? r.op} ${threshold})`;
}

function RecommendationCard({ r }: { r: Recommendation }) {
  return (
    <li>
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {r.override ? <Badge tone="danger">{OVERRIDE_LABELS[r.override]}</Badge> : null}
          <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge>
          <Badge>{dimensionLabel(r.dimensionId)}</Badge>
          <Badge>{BASIS_LABELS[r.basis]}</Badge>
        </div>
        <CardTitle>{r.title}</CardTitle>
        <p className="text-fg">{r.action}</p>
        {r.example ? <p className="text-secondary text-fg-muted">Exemple : {r.example}</p> : null}
        <p className="text-secondary text-fg-muted">
          Indicateur de suivi : <span className="text-fg">{r.kpi}</span>
        </p>
        <p className="text-secondary text-fg-muted">
          {EFFORT_LABELS[r.effort]} · {formatFcfa(r.costFcfa)} · priorité calculée {formatWithUnit(r.priority, 'none')}
        </p>
        <div className="flex flex-col gap-1">
          <p className="text-secondary font-medium text-fg">Pourquoi ce conseil</p>
          <ul className="list-disc pl-5 text-secondary text-fg-muted">
            {r.reasons.map((reason, i) => (
              <li key={i}>{describeReason(reason)}</li>
            ))}
          </ul>
        </div>
        <p className="text-secondary text-fg-muted">
          Règle {r.ruleId} · critère {r.criterionId}
        </p>
      </Card>
    </li>
  );
}

function FactRow({ def, entry, error, onChange }: { def: FactDefinition; entry: FactEntry | undefined; error: string | null; onChange: (raw: string) => void }) {
  const origin = entry && entry.origin !== 'saisie' ? ORIGIN_BADGES[entry.origin] : null;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-border py-3">
      <div className="flex min-w-48 flex-1 flex-col gap-1">
        <span className="text-fg">{def.description}</span>
        <span className="flex flex-wrap items-center gap-2 text-secondary text-fg-muted">
          {def.key} · {FACT_SOURCE_LABELS[def.source] ?? def.source}
          {origin ? <Badge tone="info">Calculé : {origin}</Badge> : null}
        </span>
      </div>
      {def.type === 'boolean' ? (
        <SelectField
          compact
          hideLabel
          label={def.description}
          value={entry?.raw ?? ''}
          options={BOOLEAN_OPTIONS}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <CompactInput
          label={def.description}
          value={entry?.raw ?? ''}
          error={error}
          suffix={UNIT_SUFFIX[def.unit]}
          onChange={onChange}
        />
      )}
    </li>
  );
}

/** Moteur de recommandations : faits saisis ou repris des autres onglets, critères de l'onglet Score. */
export function RecommendationLab({
  platform,
  sector,
  criteria,
  entries,
  onEntryChange,
  derived,
  onApplyDerived,
  onReset,
}: {
  platform: string | null;
  sector: string | null;
  criteria: Readonly<Record<string, CriterionState>>;
  entries: FactEntries;
  onEntryChange: (key: string, entry: FactEntry) => void;
  derived: readonly DerivedFact[];
  onApplyDerived: () => void;
  onReset: () => void;
}) {
  const built = useMemo(() => buildFacts(entries, FACT_CATALOG), [entries]);
  const outcome = useMemo(() => {
    try {
      return {
        result: evaluateRules({ framework: FRAMEWORK, platform, sector, criteria, facts: built.facts }),
        error: null,
      };
    } catch (e) {
      if (!(e instanceof RecommendationInputError)) throw e;
      return { result: null, error: e.message };
    }
  }, [built, platform, sector, criteria]);
  const factCount = Object.keys(built.facts).length;
  const criteriaCount = Object.keys(criteria).length;
  const result = outcome.result;

  return (
    <>
      <Card className="flex flex-col gap-4">
        <CardTitle>Données utilisées</CardTitle>
        <CardDescription>
          {factCount} fait{factCount > 1 ? 's' : ''} renseigné{factCount > 1 ? 's' : ''} sur {FACT_CATALOG.size} ·{' '}
          {criteriaCount} critère{criteriaCount > 1 ? 's' : ''} repris de l’onglet Score · {DEFAULT_RULES.rules.length} règles
          (version {DEFAULT_RULES.version}). Un fait laissé vide est N/D : les règles qui en dépendent ne se déclenchent pas.
        </CardDescription>
        <div className="flex flex-wrap gap-3">
          <Button onClick={onApplyDerived} disabled={derived.length === 0} icon={<Download aria-hidden className="size-5" />}>
            Reprendre les mesures calculées ({derived.length})
          </Button>
          <Button variant="secondary" onClick={onReset} disabled={Object.keys(entries).length === 0} icon={<Eraser aria-hidden className="size-5" />}>
            Effacer les faits
          </Button>
        </div>
        {derived.length === 0 ? (
          <p className="text-secondary text-fg-muted">
            Analysez des légendes, des images ou des statistiques dans les autres onglets pour pouvoir reprendre leurs mesures.
          </p>
        ) : null}
        {FACT_GROUPS.map((g) => {
          const count = g.facts.filter((f) => built.facts[f.key] !== undefined).length;
          return (
            <details key={g.dimension} className="rounded-button border border-border p-3">
              <summary className="cursor-pointer font-medium">
                {dimensionLabel(g.dimension)} — {count}/{g.facts.length} renseignés
              </summary>
              <ul className="flex flex-col pt-2">
                {g.facts.map((def) => (
                  <FactRow
                    key={def.key}
                    def={def}
                    entry={entries[def.key]}
                    error={built.errors[def.key] ?? null}
                    onChange={(raw) => onEntryChange(def.key, { raw, origin: 'saisie' })}
                  />
                ))}
              </ul>
            </details>
          );
        })}
      </Card>

      <section aria-label="Conseils déclenchés" className="flex flex-col gap-4">
        {outcome.error ? (
          <Alert tone="danger" title="Données refusées par le moteur">
            {outcome.error}
          </Alert>
        ) : null}
        {result ? (
          <>
            <p className="font-semibold text-fg" role="status">
              {result.recommendations.length} conseil{result.recommendations.length > 1 ? 's' : ''}
              {result.suppressed.length > 0 ? ` · ${result.suppressed.length} écarté(s) faute de preuve` : ''}
            </p>
            {result.recommendations.length === 0 ? (
              <EmptyState
                title="Aucun conseil déclenché"
                description="Aucune règle n’est satisfaite par les faits et critères renseignés. Ajoutez des données pour voir les règles réagir."
              />
            ) : (
              <ol className="flex flex-col gap-4">
                {result.recommendations.map((r) => (
                  <RecommendationCard key={r.ruleId} r={r} />
                ))}
              </ol>
            )}
          </>
        ) : null}
      </section>
    </>
  );
}
