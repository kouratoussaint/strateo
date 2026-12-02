import { growthPercent, METRIC_DEFINITIONS, ratePercent, UNAVAILABLE_REASON_LABELS_FR, type Metric, type MetricKey } from '@strateo/analytics-engine';
import { useState } from 'react';
import { Card, TextField } from '../../components/ui';
import { formatWithUnit } from '../../lab/format';

/** Saisie d'un nombre entier positif ; vide = donnée manquante (N/D), jamais 0. */
export function parseCount(text: string): { value: number | null; error: string | null } {
  const t = text.replace(/\s/g, '');
  if (t === '') return { value: null, error: null };
  if (!/^\d+$/.test(t)) return { value: null, error: 'Nombre entier positif attendu (sans virgule ni signe).' };
  const n = Number(t);
  return Number.isSafeInteger(n) ? { value: n, error: null } : { value: null, error: 'Nombre trop grand.' };
}

type Field = { readonly id: string; readonly label: string; readonly help?: string };
type Calc = {
  readonly key: MetricKey;
  readonly title: string;
  readonly fields: readonly [Field, Field];
  readonly compute: (a: number | null, b: number | null) => Metric;
};

const CALCS: readonly Calc[] = [
  {
    key: 'engagement_rate_reach',
    title: 'Taux d’engagement (portée)',
    fields: [
      { id: 'interactions', label: 'Interactions de la période' },
      { id: 'reach', label: 'Portée unique du compte', help: 'Comptes atteints sur la même période.' },
    ],
    compute: (i, r) => ratePercent('engagement_rate_reach', i, r),
  },
  {
    key: 'engagement_rate_followers',
    title: 'Taux d’engagement (abonnés)',
    fields: [
      { id: 'interactions', label: 'Interactions de la période' },
      { id: 'followers', label: 'Abonnés en fin de période' },
    ],
    compute: (i, f) => ratePercent('engagement_rate_followers', i, f),
  },
  {
    key: 'audience_growth',
    title: 'Croissance de l’audience',
    fields: [
      { id: 'start', label: 'Abonnés au début' },
      { id: 'end', label: 'Abonnés à la fin' },
    ],
    compute: (s, e) => growthPercent('audience_growth', s, e),
  },
  {
    key: 'interactions_growth',
    title: 'Évolution des interactions',
    fields: [
      { id: 'previous', label: 'Interactions de la période précédente', help: 'Période de même durée.' },
      { id: 'current', label: 'Interactions de la période' },
    ],
    compute: (p, c) => growthPercent('interactions_growth', p, c),
  },
];

function CalcCard({ calc }: { calc: Calc }) {
  const [texts, setTexts] = useState<[string, string]>(['', '']);
  const parsed = texts.map(parseCount) as [ReturnType<typeof parseCount>, ReturnType<typeof parseCount>];
  const invalid = parsed.some((p) => p.error !== null);
  const metric = invalid ? null : calc.compute(parsed[0].value, parsed[1].value);
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h3 className="text-h3 font-semibold text-fg">{calc.title}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {calc.fields.map((f, i) => (
          <TextField
            key={f.id}
            label={f.label}
            help={f.help}
            inputMode="numeric"
            value={texts[i]}
            error={parsed[i]?.error ?? undefined}
            onChange={(e) => setTexts((t) => (i === 0 ? [e.target.value, t[1]] : [t[0], e.target.value]))}
          />
        ))}
      </div>
      <output className="flex flex-col gap-1" aria-live="polite">
        <span className="text-secondary text-fg-muted">Résultat</span>
        <span className="text-h2 font-bold text-fg">{metric ? formatWithUnit(metric.value, metric.unit) : 'N/D'}</span>
        {metric?.reason ? <span className="text-secondary text-fg-muted">{UNAVAILABLE_REASON_LABELS_FR[metric.reason]}</span> : null}
      </output>
      <p className="text-secondary text-fg-muted">Calcul : {METRIC_DEFINITIONS[calc.key].definition}</p>
    </Card>
  );
}

/** Calculateur : mêmes formules que les audits (moteur de statistiques) ; une donnée manquante donne N/D, jamais 0. */
export function CalculatorTool() {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-secondary text-fg-muted">
        Saisissez les chiffres relevés dans les statistiques de la plateforme. Valeur affichée arrondie à 2 décimales ;
        un champ vide ou un dénominateur nul donne N/D.
      </p>
      {CALCS.map((c) => (
        <CalcCard key={c.key} calc={c} />
      ))}
    </div>
  );
}
