import { Briefcase, Building2, Clapperboard, Users, type LucideIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Alert, Button, Card, ErrorState, LoadingState, SelectField, TextField } from '../components/ui';
import { COUNTRIES, countryByCode, DEFAULT_COUNTRY, TIMEZONES } from '../data/geo';
import { dataErrorMessage } from '../data/messages';
import { ACCOUNT_MODE_LABELS, type AccountMode } from '../data/profiles';
import { useProfile } from '../data/useProfile';
import { useCompleteOnboarding, useSectors } from '../data/useWorkspaces';
import { CITY_MAX, WORKSPACE_NAME_MAX, type WorkspaceType } from '../data/workspaces';
import { usePageTitle } from '../hooks/usePageTitle';
import { cn } from '../lib/cn';

const MODES: readonly { mode: AccountMode; icon: LucideIcon; description: string }[] = [
  { mode: 'business', icon: Building2, description: 'Vous auditez et améliorez la présence en ligne de votre propre activité.' },
  { mode: 'creator', icon: Clapperboard, description: 'Vous développez votre audience et vos contenus en tant que créateur.' },
  { mode: 'smm', icon: Users, description: 'Vous gérez les réseaux sociaux de plusieurs clients, chacun dans un espace isolé.' },
  { mode: 'agency', icon: Briefcase, description: 'Version simplifiée : portefeuille de clients, comme un Social Media Manager.' },
];

/** Type du premier espace selon le mode choisi. */
const firstSpaceType = (mode: AccountMode, prospect: boolean): WorkspaceType =>
  mode === 'business' ? 'business' : mode === 'creator' ? 'creator' : prospect ? 'prospect' : 'client';

const forClients = (mode: AccountMode) => mode === 'smm' || mode === 'agency';

function ModeStep({ value, onChange, onNext }: { value: AccountMode | null; onChange: (m: AccountMode) => void; onNext: () => void }) {
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (value) onNext();
      }}
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-fg-muted">Comment allez-vous utiliser Stratéo ?</legend>
        {MODES.map(({ mode, icon: Icon, description }) => (
          <label
            key={mode}
            className={cn(
              'flex cursor-pointer items-start gap-4 rounded-card border p-4 transition-colors duration-(--st-motion-tab) ease-out motion-reduce:transition-none',
              value === mode ? 'border-primary bg-background' : 'border-border bg-surface hover:bg-background',
            )}
          >
            <input
              type="radio"
              name="mode"
              value={mode}
              checked={value === mode}
              onChange={() => onChange(mode)}
              className="mt-1 size-5 shrink-0 accent-(--st-primary)"
            />
            <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-primary-fg" />
            <span className="flex flex-col gap-1">
              <span className="font-semibold text-fg">{ACCOUNT_MODE_LABELS[mode]}</span>
              <span className="text-secondary text-fg-muted">{description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" block disabled={value === null}>
        Continuer
      </Button>
    </form>
  );
}

type SpaceErrors = Partial<Record<'name' | 'city', string>>;

function SpaceStep({ mode, onBack }: { mode: AccountMode; onBack: () => void }) {
  const sectors = useSectors();
  const complete = useCompleteOnboarding();
  // Identifiant fixé une fois pour toutes : une nouvelle tentative ne crée pas de second espace.
  const [workspaceId] = useState(() => crypto.randomUUID());
  const [name, setName] = useState('');
  const [prospect, setProspect] = useState(false);
  const [sectorId, setSectorId] = useState('general');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [timezone, setTimezone] = useState(countryByCode(DEFAULT_COUNTRY)?.timezone ?? 'Africa/Ouagadougou');
  const [city, setCity] = useState('');
  const [errors, setErrors] = useState<SpaceErrors>({});
  const clients = forClients(mode);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const e: SpaceErrors = {};
    const trimmed = name.trim();
    if (trimmed.length === 0) e.name = clients ? 'Indiquez le nom du client.' : 'Indiquez le nom de votre activité.';
    else if ([...trimmed].length > WORKSPACE_NAME_MAX) e.name = `${WORKSPACE_NAME_MAX} caractères au maximum.`;
    if ([...city.trim()].length > CITY_MAX) e.city = `${CITY_MAX} caractères au maximum.`;
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    complete.mutate({
      mode,
      workspace: {
        id: workspaceId,
        name: trimmed,
        type: firstSpaceType(mode, prospect),
        sectorId,
        country,
        city: city.trim() || null,
        timezone,
      },
    });
  };

  if (sectors.isPending) return <LoadingState label="Chargement des secteurs…" />;
  if (sectors.isError) {
    return <ErrorState titleAs="h2" title="Secteurs indisponibles" description={dataErrorMessage(sectors.error)} onRetry={() => void sectors.refetch()} />;
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-fg-muted">
        {clients
          ? 'Ajoutez votre premier client. Chaque client dispose d’un espace isolé ; vous pourrez en ajouter d’autres ensuite.'
          : 'Créez l’espace de votre activité. Ces informations servent à adapter les audits et les recommandations.'}
      </p>
      {complete.isError ? (
        <Alert tone="danger" title="Création impossible">
          {dataErrorMessage(complete.error)} Vous pouvez réessayer sans risque de doublon.
        </Alert>
      ) : null}
      <TextField
        label={clients ? 'Nom du client' : mode === 'creator' ? 'Nom de créateur ou de la chaîne' : 'Nom de l’activité'}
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
                name="relation"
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
      <TextField label="Ville" maxLength={CITY_MAX} value={city} onChange={(e) => setCity(e.target.value)} error={errors.city} help="Facultatif." />
      <SelectField
        label="Fuseau horaire"
        value={timezone}
        onChange={(e) => setTimezone(e.target.value)}
        options={TIMEZONES.map((t) => ({ value: t, label: t.replace('_', ' ') }))}
        help="Utilisé pour les heures de publication et les périodes d’analyse."
      />
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="ghost" onClick={onBack} disabled={complete.isPending}>
          Retour
        </Button>
        <Button type="submit" loading={complete.isPending}>
          {clients ? 'Ajouter le client' : 'Créer mon espace'}
        </Button>
      </div>
    </form>
  );
}

/** Premier accueil : choix du mode puis création du premier espace. */
export function OnboardingPage() {
  usePageTitle('Bienvenue');
  const profile = useProfile();
  const { gateway } = useAuth();
  const [mode, setMode] = useState<AccountMode | null>(null);
  const [step, setStep] = useState<'mode' | 'space'>('mode');

  if (profile.isPending) return <LoadingState label="Ouverture de votre compte…" />;
  if (profile.isError) {
    return (
      <main id="contenu" tabIndex={-1} className="p-(--st-screen-margin)">
        <ErrorState titleAs="h1" title="Compte indisponible" description={dataErrorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      </main>
    );
  }
  // Accueil déjà terminé : retour à l'application.
  if (profile.data.accountMode !== null) return <Navigate to="/" replace />;

  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen place-items-center p-(--st-screen-margin) py-10">
      <div className="motion-enter flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center gap-3">
          <img src="/brand/symbole.svg" alt="" width={36} height={42} className="h-10 w-auto" />
          <span className="text-h3 font-semibold text-fg">Stratéo</span>
        </div>
        <Card className="flex flex-col gap-5 p-6">
          <div className="flex flex-col gap-1">
            <p className="text-secondary text-fg-muted">Étape {step === 'mode' ? 1 : 2} sur 2</p>
            <h1 className="text-h2 font-semibold text-fg">
              {step === 'mode'
                ? `Bienvenue${profile.data.displayName ? ` ${profile.data.displayName}` : ''}`
                : mode && forClients(mode)
                  ? 'Votre premier client'
                  : 'Votre espace'}
            </h1>
          </div>
          {step === 'mode' || mode === null ? (
            <ModeStep value={mode} onChange={setMode} onNext={() => setStep('space')} />
          ) : (
            <SpaceStep mode={mode} onBack={() => setStep('mode')} />
          )}
        </Card>
        <div className="flex justify-center">
          <Button variant="ghost" size="sm" onClick={() => void gateway.signOut()}>
            Se déconnecter
          </Button>
        </div>
      </div>
    </main>
  );
}
