import { FileUp } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { AccountImportValues } from '../../audit/draft';
import { Alert, Button, SelectField } from '../../components/ui';
import {
  ACCOUNT_FIELD_LABELS,
  ACCOUNT_FIELDS,
  guessAccountMapping,
  rowsToAccountStats,
  type AccountField,
  type AccountMapping,
  type Derived,
} from '../../imports/account';
import { guessDateOrder, type DateOrder } from '../../imports/posts';
import { IMPORT_ERROR_MESSAGES, ImportError, type ImportedTable } from '../../imports/table';
import { readImportFile } from './ImportPosts';

type Loaded = { readonly name: string; readonly sha256: string; readonly table: ImportedTable };

const fr = (n: number) => n.toLocaleString('fr-FR');

function Line({ label, derived }: { label: string; derived: Derived }) {
  return (
    <li>
      {label} :{' '}
      {derived.value === null ? (
        <>
          <strong>N/D</strong> <span className="text-fg-muted">({derived.reason})</span>
        </>
      ) : (
        <>
          <strong>{fr(derived.value)}</strong> <span className="text-fg-muted">({derived.basis})</span>
        </>
      )}
    </li>
  );
}

/**
 * Import des statistiques du compte depuis un export quotidien (CSV ou XLSX) : abonnés au début et à la fin, interactions
 * de la période. Rien n'est estimé (valeur impossible à établir : N/D avec sa raison) ; la portée n'est jamais importée.
 */
export function ImportAccountStats({
  periodStart,
  periodEnd,
  onImport,
}: {
  periodStart: string;
  periodEnd: string;
  onImport: (values: AccountImportValues, label: string) => void;
}) {
  const inputId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mapping, setMapping] = useState<AccountMapping | null>(null);
  const [order, setOrder] = useState<DateOrder>('dmy');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState(false);

  const result = useMemo(
    () => (loaded && mapping && mapping.date !== null ? rowsToAccountStats(loaded.table, mapping, { order, periodStart, periodEnd }) : null),
    [loaded, mapping, order, periodStart, periodEnd],
  );

  const choose = async (file: File | undefined) => {
    setLoaded(null);
    setMapping(null);
    setError(null);
    setChecked(false);
    setDone(false);
    if (!file) return;
    setBusy(true);
    try {
      const l = await readImportFile(file);
      const m = guessAccountMapping(l.table.headers);
      setLoaded(l);
      setMapping(m);
      setOrder(guessDateOrder(m.date === null ? [] : l.table.rows.map((r) => r[m.date as number] ?? '')));
    } catch (e) {
      setError(e instanceof ImportError ? IMPORT_ERROR_MESSAGES[e.kind] : IMPORT_ERROR_MESSAGES.malformed);
    } finally {
      setBusy(false);
    }
  };

  const values: AccountImportValues = result
    ? Object.fromEntries(
        (['followersStart', 'followersEnd', 'interactions'] as const).flatMap((f) => (result[f].value === null ? [] : [[f, result[f].value]])),
      )
    : {};
  const usable = Object.keys(values).length > 0;

  return (
    <section className="flex flex-col gap-4 rounded-button border border-border p-4" aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`} className="flex items-center gap-2 font-semibold text-fg">
        <FileUp aria-hidden className="size-5" /> Importer un export quotidien du compte
      </h3>
      <p className="text-secondary text-fg-muted">
        CSV ou Excel (XLSX), une ligne par jour. Le fichier est lu sur cet appareil et n’est pas envoyé. Les abonnés sont lus au début et à la
        fin de la période, les interactions additionnées jour par jour ; la portée n’est jamais additionnée (comptes uniques) : saisissez celle
        de la période indiquée par la plateforme.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-medium text-fg">
          Fichier d’export quotidien
        </label>
        <input
          id={inputId}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void choose(file);
          }}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
      </div>
      {error ? (
        <Alert tone="danger" title="Import impossible">
          {error}
        </Alert>
      ) : null}
      {done ? (
        <Alert tone="success" title="Statistiques utilisées">
          Les valeurs établies ont été reportées ci-dessous ; elles restent modifiables.
        </Alert>
      ) : null}
      {loaded && mapping ? (
        <>
          <p className="text-fg">
            {loaded.name} · {loaded.table.detail} · {loaded.table.rows.length} ligne{loaded.table.rows.length > 1 ? 's' : ''}
          </p>
          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <legend className="mb-2 font-medium text-fg">Correspondance des colonnes</legend>
            {ACCOUNT_FIELDS.map((f: AccountField) => (
              <SelectField
                key={f}
                label={ACCOUNT_FIELD_LABELS[f]}
                value={mapping[f] === null ? '' : String(mapping[f])}
                onChange={(e) => {
                  setChecked(false);
                  setMapping({ ...mapping, [f]: e.target.value === '' ? null : Number(e.target.value) });
                }}
                options={[{ value: '', label: '— Non importé —' }, ...loaded.table.headers.map((h, i) => ({ value: String(i), label: h }))]}
              />
            ))}
            <SelectField
              label="Ordre des dates"
              value={order}
              onChange={(e) => {
                setChecked(false);
                setOrder(e.target.value as DateOrder);
              }}
              options={[
                { value: 'dmy', label: 'Jour/mois/année' },
                { value: 'mdy', label: 'Mois/jour/année' },
              ]}
            />
          </fieldset>
          {result === null ? (
            <Alert tone="warning" title="Colonne de date requise">
              Choisissez la colonne qui contient la date de chaque ligne.
            </Alert>
          ) : (
            <div className="flex flex-col gap-3" aria-live="polite">
              <p className="text-fg">
                {result.daysCovered} jour{result.daysCovered > 1 ? 's' : ''} de la période sur {result.periodDays} dans le fichier
                {result.duplicates > 0 ? ` · ${result.duplicates} date(s) en double, écartée(s)` : ''}
                {result.withoutDate > 0 ? ` · ${result.withoutDate} ligne(s) sans date lisible` : ''}
              </p>
              <ul className="flex flex-col gap-1 text-fg">
                <Line label="Abonnés au début" derived={result.followersStart} />
                <Line label="Abonnés à la fin" derived={result.followersEnd} />
                <Line label="Interactions de la période" derived={result.interactions} />
                <li>
                  Portée : <strong>non importée</strong> <span className="text-fg-muted">(à saisir depuis le tableau de bord du réseau)</span>
                </li>
              </ul>
              {result.issues.length > 0 ? (
                <ul className="flex flex-col gap-1 text-secondary text-fg-muted">
                  {result.issues.slice(0, 10).map((i) => (
                    <li key={`${i.row}-${i.field}`}>
                      Ligne {i.row}, {ACCOUNT_FIELD_LABELS[i.field].toLowerCase()} : « {i.value.slice(0, 40)} » illisible
                    </li>
                  ))}
                  {result.issues.length > 10 ? <li>… et {result.issues.length - 10} autre(s)</li> : null}
                </ul>
              ) : null}
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-(--st-primary)" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                <span className="text-fg">J’ai vérifié les valeurs extraites</span>
              </label>
              <div>
                <Button
                  disabled={!checked || !usable}
                  onClick={() => {
                    onImport(values, `export « ${loaded.name} », empreinte SHA-256 ${loaded.sha256.slice(0, 12)}`);
                    setDone(true);
                    setChecked(false);
                  }}
                >
                  Utiliser ces valeurs
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
