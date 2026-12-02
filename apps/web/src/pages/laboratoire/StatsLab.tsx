import {
  analyzeAccount,
  AnalyticsInputError,
  analyzePosts,
  POST_FORMATS,
  UNAVAILABLE_REASON_LABELS_FR,
  type AccountAnalysis,
  type Metric,
  type PostAnalysis,
} from '@strateo/analytics-engine';
import { ChartNoAxesColumn } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Alert, Button, Card, CardDescription, CardTitle, TextField } from '../../components/ui';
import { factsFromStats, type DerivedFact } from '../../lab/facts';
import { formatNumber, formatWithUnit } from '../../lab/format';
import { FORMAT_LABELS, METRIC_LABELS, WEEKDAY_LABELS } from '../../lab/labels';
import { parseCount, parsePosts, POST_COLUMNS, type PostLineError } from '../../lab/parse';
import { DerivedFactsNote, StatGrid, TextArea } from './controls';

/** Fuseau de l'espace : UTC+0 (Ouagadougou), comme le défaut du moteur. */
const UTC_OFFSET_MINUTES = 0;

const ACCOUNT_FIELDS = [
  ['followersStart', 'Abonnés au début de la période'],
  ['followersEnd', 'Abonnés à la fin de la période'],
  ['reach', 'Portée unique du compte sur la période'],
  ['interactions', 'Interactions de la période'],
] as const;
type AccountField = (typeof ACCOUNT_FIELDS)[number][0];

interface StatsResult {
  readonly account: AccountAnalysis | null;
  readonly posts: PostAnalysis | null;
  readonly allTimed: boolean;
  readonly facts: readonly DerivedFact[];
}

function MetricGrid({ metrics }: { metrics: readonly Metric[] }) {
  return (
    <StatGrid
      items={metrics.map((m) => ({
        label: METRIC_LABELS[m.key],
        value: formatWithUnit(m.value, m.unit),
        hint: m.reason !== null ? `${UNAVAILABLE_REASON_LABELS_FR[m.reason]}. ${m.definition}` : m.definition,
      }))}
    />
  );
}

function Distribution({ title, rows }: { title: string; rows: readonly (readonly [string, number])[] }) {
  return (
    <table className="w-full text-secondary">
      <caption className="pb-2 text-left font-medium text-fg">{title}</caption>
      <tbody>
        {rows.map(([label, n]) => (
          <tr key={label} className="border-t border-border">
            <th scope="row" className="py-2 text-left font-normal text-fg-muted">
              {label}
            </th>
            <td className="py-2 text-right font-semibold">{formatNumber(n)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Moteur de statistiques : compte (abonnés, portée, interactions) et liste de publications. */
export function StatsLab({ onDerived }: { onDerived: (facts: DerivedFact[]) => void }) {
  const completeId = useId();
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [account, setAccount] = useState<Record<AccountField, string>>({
    followersStart: '',
    followersEnd: '',
    reach: '',
    interactions: '',
  });
  const [postsText, setPostsText] = useState('');
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AccountField, string>>>({});
  const [lineErrors, setLineErrors] = useState<PostLineError[]>([]);
  const [result, setResult] = useState<StatsResult | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setResult(null);
    if (start === '' || end === '') {
      setError('Indiquez le début et la fin de la période.');
      return;
    }
    const values: Partial<Record<AccountField, number | null>> = {};
    const errors: Partial<Record<AccountField, string>> = {};
    for (const [key] of ACCOUNT_FIELDS) {
      const parsed = parseCount(account[key]);
      if (parsed.error !== null) errors[key] = parsed.error;
      else values[key] = parsed.value;
    }
    setFieldErrors(errors);
    const parsedPosts = postsText.trim().length > 0 ? parsePosts(postsText, UTC_OFFSET_MINUTES) : null;
    setLineErrors(parsedPosts?.errors ?? []);
    if (Object.keys(errors).length > 0 || (parsedPosts && parsedPosts.errors.length > 0)) {
      setError('Corrigez les valeurs signalées : aucune ligne n’est ignorée en silence.');
      return;
    }
    const hasAccount = ACCOUNT_FIELDS.some(([key]) => values[key] !== null && values[key] !== undefined);
    if (!hasAccount && parsedPosts === null) {
      setError('Renseignez des chiffres du compte ou une liste de publications.');
      return;
    }
    try {
      const period = { start, end };
      const accountAnalysis = hasAccount ? analyzeAccount({ period, ...values }) : null;
      const postAnalysis = parsedPosts
        ? analyzePosts(parsedPosts.posts, { period, utcOffsetMinutes: UTC_OFFSET_MINUTES, postsComplete: complete })
        : null;
      const facts = factsFromStats(postAnalysis, accountAnalysis);
      setError(null);
      setResult({ account: accountAnalysis, posts: postAnalysis, allTimed: parsedPosts?.allTimed ?? true, facts });
      onDerived(facts);
    } catch (e) {
      if (!(e instanceof AnalyticsInputError)) throw e;
      setError(`Données refusées par le moteur : ${e.message}.`);
    }
  };

  const p = result?.posts ?? null;
  return (
    <>
      <Card>
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-secondary font-medium text-fg">Période analysée (dates incluses, fuseau UTC+0)</legend>
            <TextField label="Début" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
            <TextField label="Fin" type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
          </fieldset>
          <fieldset className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-secondary font-medium text-fg">Chiffres du compte (facultatifs, vide = N/D)</legend>
            {ACCOUNT_FIELDS.map(([key, label]) => (
              <TextField
                key={key}
                label={label}
                inputMode="numeric"
                value={account[key]}
                error={fieldErrors[key] ?? null}
                onChange={(e) => setAccount((a) => ({ ...a, [key]: e.target.value }))}
              />
            ))}
          </fieldset>
          <TextArea
            label="Publications (facultatif)"
            value={postsText}
            onChange={(e) => setPostsText(e.target.value)}
            rows={7}
            className="font-mono"
            placeholder={'2026-11-03 18:30;image;120;14;3;5;2100\n05/11/2026;reel;340;22;9;;5400'}
            help={`Une publication par ligne : ${POST_COLUMNS.join(' ; ')}. Date AAAA-MM-JJ ou JJ/MM/AAAA, heure facultative. Colonne vide = N/D.`}
          />
          <div className="flex items-start gap-3">
            <input
              id={completeId}
              type="checkbox"
              checked={complete}
              onChange={(e) => setComplete(e.target.checked)}
              className="mt-1 size-5 shrink-0 accent-(--st-primary)"
            />
            <label htmlFor={completeId} className="text-secondary text-fg">
              Cette liste contient toutes les publications de la période (export ou API). Sans cette case, les mesures de
              volume et de rythme restent N/D : un échantillon ne permet pas de les calculer.
            </label>
          </div>
          {error ? (
            <Alert tone="danger" title="Analyse impossible">
              {error}
              {lineErrors.length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {lineErrors.map((l) => (
                    <li key={`${l.line}-${l.message}`}>
                      Ligne {l.line} : {l.message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Alert>
          ) : null}
          <div>
            <Button type="submit" icon={<ChartNoAxesColumn aria-hidden className="size-5" />}>
              Calculer les statistiques
            </Button>
          </div>
        </form>
      </Card>

      {result ? (
        <section aria-label="Résultats des statistiques" className="flex flex-col gap-6">
          {result.account ? (
            <Card className="flex flex-col gap-4">
              <CardTitle>Compte</CardTitle>
              <CardDescription>
                Période de {result.account.days} jours. Chaque valeur indique sa définition ; N/D n’est jamais remplacé par 0.
              </CardDescription>
              <MetricGrid metrics={result.account.metrics} />
            </Card>
          ) : null}
          {p ? (
            <Card className="flex flex-col gap-4">
              <CardTitle>Publications</CardTitle>
              <CardDescription>
                {p.postCount} publication{p.postCount > 1 ? 's' : ''} datée{p.postCount > 1 ? 's' : ''} dans la période ·{' '}
                {p.outsidePeriodCount} hors période · {p.undatedCount} sans date ·{' '}
                {p.postsComplete ? 'liste complète' : 'échantillon'}.
              </CardDescription>
              <MetricGrid metrics={p.metrics} />
              <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2">
                <Distribution title="Jour de publication" rows={WEEKDAY_LABELS.map((d, i) => [d, p.weekdayCounts[i] ?? 0] as const)} />
                <Distribution
                  title="Formats"
                  rows={POST_FORMATS.filter((f) => p.formatCounts[f] > 0).map((f) => [FORMAT_LABELS[f], p.formatCounts[f]] as const)}
                />
                {result.allTimed ? (
                  <Distribution
                    title="Heure de publication"
                    rows={p.hourCounts.flatMap((n, h) => (n > 0 ? [[`${String(h).padStart(2, '0')} h`, n] as const] : []))}
                  />
                ) : (
                  <p className="text-secondary text-fg-muted">
                    Répartition horaire non affichée : au moins une publication n’a pas d’heure.
                  </p>
                )}
              </div>
              {Object.keys(p.interactionsByFormat).length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p className="text-secondary font-medium text-fg">Interactions moyennes par format</p>
                  <StatGrid
                    items={POST_FORMATS.flatMap((f) => {
                      const m = p.interactionsByFormat[f];
                      return m
                        ? [
                            {
                              label: FORMAT_LABELS[f],
                              value: formatWithUnit(m.value, m.unit),
                              hint: m.reason !== null ? UNAVAILABLE_REASON_LABELS_FR[m.reason] : undefined,
                            },
                          ]
                        : [];
                    })}
                  />
                </div>
              ) : null}
            </Card>
          ) : null}
          <DerivedFactsNote facts={result.facts} />
        </section>
      ) : null}
    </>
  );
}
