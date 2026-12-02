import { FileUp } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { PostDraft } from '../../audit/draft';
import { Alert, Button, SelectField } from '../../components/ui';
import { decodeText, parseCsv } from '../../imports/csv';
import {
  guessDateOrder,
  guessMapping,
  POST_FIELD_LABELS,
  POST_FIELDS,
  rowsToPosts,
  sha256Hex,
  type DateOrder,
  type Mapping,
  type PostField,
} from '../../imports/posts';
import { IMPORT_ERROR_MESSAGES, ImportError, LIMITS, type ImportedTable } from '../../imports/table';
import { readXlsx } from '../../imports/xlsx';

type Loaded = { readonly name: string; readonly sha256: string; readonly table: ImportedTable };

const FORMAT_LABELS: Readonly<Record<string, string>> = {
  image: 'Image',
  carousel: 'Carrousel',
  video: 'Vidéo',
  reel: 'Reel',
  story: 'Story',
  text: 'Texte',
  link: 'Lien',
  other: 'Autre',
};

/** Lecture du fichier sur l'appareil : XLSX reconnu à sa signature d'archive, sinon CSV. Rien n'est envoyé. */
export async function readImportFile(file: File): Promise<Loaded> {
  if (file.size > LIMITS.maxBytes) throw new ImportError('too_large');
  if (file.size === 0) throw new ImportError('empty');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const lower = file.name.toLowerCase();
  let table: ImportedTable;
  if (isZip) {
    if (!lower.endsWith('.xlsx')) throw new ImportError('unsupported');
    table = readXlsx(bytes);
  } else if (lower.endsWith('.csv') || lower.endsWith('.txt') || file.type === 'text/csv') {
    table = parseCsv(decodeText(bytes));
  } else {
    throw new ImportError('unsupported');
  }
  return { name: file.name, sha256: await sha256Hex(bytes), table };
}

/**
 * Import de publications depuis un export (CSV ou XLSX) : correspondance des colonnes, aperçu, valeurs illisibles
 * signalées et laissées vides (N/D), confirmation explicite avant d'alimenter la saisie (toujours modifiable ensuite).
 */
export function ImportPosts({
  periodStart,
  periodEnd,
  existing,
  onImport,
}: {
  periodStart: string;
  periodEnd: string;
  existing: number;
  onImport: (posts: readonly PostDraft[], label: string, complete: boolean) => void;
}) {
  const inputId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [order, setOrder] = useState<DateOrder>('dmy');
  const [complete, setComplete] = useState(false);
  const [checked, setChecked] = useState(false);

  const result = useMemo(
    () => (loaded && mapping ? rowsToPosts(loaded.table, mapping, { order, periodStart, periodEnd, keyPrefix: `import-${loaded.sha256.slice(0, 8)}` }) : null),
    [loaded, mapping, order, periodStart, periodEnd],
  );

  const choose = async (file: File | undefined) => {
    setLoaded(null);
    setMapping(null);
    setError(null);
    setChecked(false);
    if (!file) return;
    setBusy(true);
    try {
      const l = await readImportFile(file);
      const m = guessMapping(l.table.headers);
      setLoaded(l);
      setMapping(m);
      setOrder(guessDateOrder(m.date === null ? [] : l.table.rows.map((r) => r[m.date as number] ?? '')));
    } catch (e) {
      setError(e instanceof ImportError ? IMPORT_ERROR_MESSAGES[e.kind] : IMPORT_ERROR_MESSAGES.malformed);
    } finally {
      setBusy(false);
    }
  };

  const setField = (field: PostField, value: string) => {
    if (!mapping) return;
    setChecked(false);
    setMapping({ ...mapping, [field]: value === '' ? null : Number(value) });
  };

  return (
    <section className="flex flex-col gap-4 rounded-button border border-border p-4" aria-labelledby={`${inputId}-title`}>
      <h3 id={`${inputId}-title`} className="flex items-center gap-2 font-semibold text-fg">
        <FileUp aria-hidden className="size-5" /> Importer un export de publications
      </h3>
      <p className="text-secondary text-fg-muted">
        CSV ou Excel (XLSX), 10 Mo au maximum. Le fichier est lu sur cet appareil et n’est pas envoyé : seuls les nombres que vous
        confirmez sont utilisés, avec le nom et l’empreinte du fichier comme source.
      </p>
      <div className="flex flex-col gap-1">
        <label htmlFor={inputId} className="font-medium text-fg">
          Fichier d’export
        </label>
        <input
          id={inputId}
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={busy}
          onChange={(e) => void choose(e.target.files?.[0])}
          className="text-fg file:mr-3 file:rounded-button file:border file:border-input file:bg-surface file:px-4 file:py-2 file:text-primary-fg"
        />
      </div>
      {error ? (
        <Alert tone="danger" title="Import impossible">
          {error}
        </Alert>
      ) : null}
      {loaded && mapping && result ? (
        <>
          <p className="text-fg">
            {loaded.name} · {loaded.table.detail} · {loaded.table.rows.length} ligne{loaded.table.rows.length > 1 ? 's' : ''}
          </p>
          <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <legend className="mb-2 font-medium text-fg">Correspondance des colonnes</legend>
            {POST_FIELDS.map((f) => (
              <SelectField
                key={f}
                label={POST_FIELD_LABELS[f]}
                value={mapping[f] === null ? '' : String(mapping[f])}
                onChange={(e) => setField(f, e.target.value)}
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
          {mapping.date === null ? (
            <Alert tone="warning" title="Colonne de date requise">
              Choisissez la colonne qui contient la date de publication.
            </Alert>
          ) : (
            <div className="flex flex-col gap-3" aria-live="polite">
              <ul className="flex flex-col gap-1 text-fg">
                <li>
                  <strong>{result.posts.length}</strong> publication{result.posts.length > 1 ? 's' : ''} dans la période de l’audit
                </li>
                {result.outsidePeriod > 0 ? <li>{result.outsidePeriod} ligne(s) hors de la période, écartée(s)</li> : null}
                {result.withoutDate > 0 ? <li>{result.withoutDate} ligne(s) sans date lisible, écartée(s)</li> : null}
                {result.issues.length > 0 ? (
                  <li>{result.issues.length} valeur(s) illisible(s), laissée(s) vides (N/D, jamais 0)</li>
                ) : null}
              </ul>
              {result.issues.length > 0 ? (
                <ul className="flex flex-col gap-1 text-secondary text-fg-muted">
                  {result.issues.slice(0, 10).map((i) => (
                    <li key={`${i.row}-${i.field}`}>
                      Ligne {i.row}, {POST_FIELD_LABELS[i.field].toLowerCase()} : « {i.value.slice(0, 40)} »
                    </li>
                  ))}
                  {result.issues.length > 10 ? <li>… et {result.issues.length - 10} autre(s)</li> : null}
                </ul>
              ) : null}
              {result.posts.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-secondary">
                    <caption className="sr-only">Aperçu des publications importées</caption>
                    <thead>
                      <tr className="border-b border-border text-fg-muted">
                        {['Date', 'Heure', 'Format', 'Légende', 'Réactions', 'Commentaires', 'Partages', 'Enreg.', 'Portée'].map((h) => (
                          <th key={h} scope="col" className="py-1 pr-2 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.posts.slice(0, 10).map((p) => (
                        <tr key={p.key} className="border-b border-border text-fg">
                          <td className="py-1 pr-2">{p.date}</td>
                          <td className="py-1 pr-2">{p.time || 'N/D'}</td>
                          <td className="py-1 pr-2">{FORMAT_LABELS[p.format]}</td>
                          <td className="max-w-48 truncate py-1 pr-2">{p.caption || '—'}</td>
                          {(['reactions', 'comments', 'shares', 'saves', 'reach'] as const).map((f) => (
                            <td key={f} className="py-1 pr-2">
                              {p[f] || 'N/D'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {result.posts.length > 10 ? <p className="text-secondary text-fg-muted">Aperçu des 10 premières publications.</p> : null}
                </div>
              ) : null}
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-(--st-primary)" checked={complete} onChange={(e) => setComplete(e.target.checked)} />
                <span className="text-fg">Ce fichier contient toutes les publications de la période</span>
              </label>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 size-5 accent-(--st-primary)" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                <span className="text-fg">J’ai vérifié les valeurs extraites</span>
              </label>
              {existing > 0 ? (
                <p className="text-secondary text-fg-muted">Les {existing} publication(s) déjà saisie(s) seront remplacées.</p>
              ) : null}
              <div>
                <Button
                  disabled={!checked || result.posts.length === 0}
                  onClick={() => onImport(result.posts, `export « ${loaded.name} », empreinte SHA-256 ${loaded.sha256.slice(0, 12)}`, complete)}
                >
                  Utiliser {result.posts.length} publication{result.posts.length > 1 ? 's' : ''}
                </Button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
