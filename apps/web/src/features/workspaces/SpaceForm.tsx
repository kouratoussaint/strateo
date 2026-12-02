import { useState, type FormEvent, type ReactNode } from 'react';
import { Alert, Button, ErrorState, LoadingState, SelectField, TextField } from '../../components/ui';
import { COUNTRIES, countryByCode, DEFAULT_COUNTRY, TIMEZONES } from '../../data/geo';
import { dataErrorMessage } from '../../data/messages';
import { useSectors } from '../../data/useWorkspaces';
import { CITY_MAX, WORKSPACE_NAME_MAX, type SetupWorkspaceInput, type WorkspaceType } from '../../data/workspaces';

type Errors = Partial<Record<'name' | 'city', string>>;

export type SpaceFormProps = {
  /** Client ou prospect (portefeuille SMM) plutôt que sa propre activité. */
  readonly clients: boolean;
  /** Type de l'espace lorsqu'il ne s'agit pas d'un client (entreprise ou créateur). */
  readonly ownType?: 'business' | 'creator';
  readonly nameLabel: string;
  readonly submitLabel: string;
  readonly pending: boolean;
  readonly error: unknown;
  readonly onSubmit: (input: SetupWorkspaceInput) => void;
  readonly secondaryAction?: ReactNode;
};

/**
 * Formulaire de création d'un espace (premier accueil, ajout d'un client). L'identifiant est tiré une seule
 * fois : une nouvelle tentative après un échec ne crée pas de second espace (ADR-0019).
 */
export function SpaceForm({
  clients,
  ownType = 'business',
  nameLabel,
  submitLabel,
  pending,
  error,
  onSubmit,
  secondaryAction,
}: SpaceFormProps) {
  const sectors = useSectors();
  const [workspaceId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [prospect, setProspect] = useState(false);
  const [sectorId, setSectorId] = useState('general');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [timezone, setTimezone] = useState(countryByCode(DEFAULT_COUNTRY)?.timezone ?? 'Africa/Ouagadougou');
  const [city, setCity] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const e: Errors = {};
    const trimmed = name.trim();
    if (trimmed.length === 0) e.name = clients ? 'Indiquez le nom du client.' : 'Indiquez le nom de votre activité.';
    else if ([...trimmed].length > WORKSPACE_NAME_MAX) e.name = `${WORKSPACE_NAME_MAX} caractères au maximum.`;
    if ([...city.trim()].length > CITY_MAX) e.city = `${CITY_MAX} caractères au maximum.`;
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    const type: WorkspaceType = clients ? (prospect ? 'prospect' : 'client') : ownType;
    onSubmit({ id: workspaceId, name: trimmed, type, sectorId, country, city: city.trim() || null, timezone });
  };

  if (sectors.isPending) return <LoadingState label="Chargement des secteurs…" />;
  if (sectors.isLoadingError) {
    return (
      <ErrorState
        titleAs="h2"
        title="Secteurs indisponibles"
        description={dataErrorMessage(sectors.error)}
        onRetry={() => void sectors.refetch()}
      />
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {error ? (
        <Alert tone="danger" title="Création impossible">
          {dataErrorMessage(error)} Vous pouvez réessayer sans risque de doublon.
        </Alert>
      ) : null}
      <TextField
        label={nameLabel}
        required
        maxLength={WORKSPACE_NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.name}
      />
      {clients ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-secondary font-medium text-fg">Relation</legend>
          {[
            { value: false, label: 'Client', help: 'Vous travaillez déjà pour lui.' },
            { value: true, label: 'Prospect', help: 'Audit à partir de données professionnelles accessibles et autorisées.' },
          ].map((o) => (
            <label key={o.label} className="flex items-start gap-3">
              <input
                type="radio"
                name={`relation-${workspaceId}`}
                checked={prospect === o.value}
                onChange={() => setProspect(o.value)}
                className="mt-1 size-5 shrink-0 accent-(--st-primary)"
              />
              <span>
                <span className="font-medium text-fg">{o.label}</span>
                <span className="block text-secondary text-fg-muted">{o.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <SelectField
        label="Secteur d’activité"
        value={sectorId}
        onChange={(e) => setSectorId(e.target.value)}
        options={sectors.data.map((s) => ({ value: s.id, label: s.label }))}
      />
      <SelectField
        label="Pays"
        value={country}
        onChange={(e) => {
          setCountry(e.target.value);
          const tz = countryByCode(e.target.value)?.timezone;
          if (tz) setTimezone(tz);
        }}
        options={COUNTRIES.map((c) => ({ value: c.code, label: c.label }))}
      />
      <TextField
        label="Ville"
        maxLength={CITY_MAX}
        value={city}
        onChange={(e) => setCity(e.target.value)}
        error={errors.city}
        help="Facultatif."
      />
      <SelectField
        label="Fuseau horaire"
        value={timezone}
        onChange={(e) => setTimezone(e.target.value)}
        options={TIMEZONES.map((t) => ({ value: t, label: t }))}
        help="Utilisé pour les heures de publication et les périodes d’analyse."
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        {secondaryAction ?? <span />}
        <Button type="submit" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
