import { IconTile } from '../components/visual';
import { LogOut, UserRound } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth, useCurrentUser } from '../auth/AuthProvider';
import { ThemeSwitch } from '../components/theme-switch';
import { Alert, Button, Card, ErrorState, Skeleton, TextField } from '../components/ui';
import { ACCOUNT_MODE_LABELS, DISPLAY_NAME_MAX } from '../data/profiles';
import { dataErrorMessage } from '../data/messages';
import { useMyLogo, useSetMyLogo } from '../data/useBrand';
import { useProfile, useUpdateDisplayName } from '../data/useProfile';
import { LogoPicker } from '../features/brand/LogoPicker';
import { ComfortSettings } from '../features/account/ComfortSettings';
import { DataSection } from '../features/account/DataSection';
import { usePageTitle } from '../hooks/usePageTitle';
import { LABORATOIRE_ENABLED, LABORATOIRE_ROUTE } from '../lab/enabled';
import { useTheme } from '../theme/ThemeContext';

function DisplayNameForm({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const update = useUpdateDisplayName();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length === 0) return setFieldError('Le nom affiché ne peut pas être vide.');
    if ([...trimmed].length > DISPLAY_NAME_MAX) return setFieldError(`${DISPLAY_NAME_MAX} caractères au maximum.`);
    setFieldError(null);
    update.mutate(trimmed);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      <TextField
        label="Nom affiché"
        autoComplete="name"
        maxLength={DISPLAY_NAME_MAX}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          update.reset();
        }}
        error={fieldError}
      />
      {update.isSuccess ? <Alert tone="success" title="Nom enregistré" /> : null}
      {update.isError ? (
        <Alert tone="danger" title="Enregistrement impossible">
          {dataErrorMessage(update.error)}
        </Alert>
      ) : null}
      <div>
        <Button type="submit" variant="secondary" loading={update.isPending} disabled={value.trim() === initial.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

/** Logo du préparateur, affiché dans les rapports qu'il génère (« Préparé par », ADR-0033). */
function ReportLogoSection() {
  const logo = useMyLogo();
  const setLogo = useSetMyLogo();
  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 font-medium text-fg">Logo de vos rapports</h2>
        <p className="text-secondary text-fg-muted">
          Votre logo (agence, activité de SMM ou de conseil) figure en haut des rapports PDF que vous préparez. Il n’est
          visible que de vous et des destinataires de vos rapports.
        </p>
      </div>
      {logo.isPending ? <Skeleton className="h-28 w-full" /> : null}
      {logo.isLoadingError ? (
        <ErrorState titleAs="h3" title="Logo indisponible" description={dataErrorMessage(logo.error)} onRetry={() => void logo.refetch()} />
      ) : null}
      {logo.data !== undefined ? (
        <LogoPicker
          label="Choisir votre logo"
          alt="Votre logo"
          logo={logo.data}
          editable
          busy={setLogo.isPending}
          error={setLogo.error}
          onChange={(next) => setLogo.mutate(next)}
        />
      ) : null}
    </Card>
  );
}

/** Profil et paramètres du compte. */
export function ProfilePage() {
  usePageTitle('Profil');
  const user = useCurrentUser();
  const { gateway } = useAuth();
  const { theme, setTheme } = useTheme();
  const profile = useProfile();
  const [signingOut, setSigningOut] = useState(false);
  const devTools = import.meta.env.DEV || LABORATOIRE_ENABLED;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={UserRound} tone="violet" size="lg" />
          Profil
        </h1>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Informations</h2>
        <dl className="flex flex-col gap-1">
          <dt className="text-secondary text-fg-muted">Adresse e-mail</dt>
          <dd className="font-medium break-all text-fg">{user.email ?? 'Non renseignée'}</dd>
          {profile.data?.accountMode ? (
            <>
              <dt className="mt-2 text-secondary text-fg-muted">Mode d’utilisation</dt>
              <dd className="font-medium text-fg">{ACCOUNT_MODE_LABELS[profile.data.accountMode]}</dd>
            </>
          ) : null}
        </dl>
        {profile.isPending ? <Skeleton className="h-14 w-full" /> : null}
        {profile.isLoadingError ? (
          <ErrorState titleAs="h3" title="Profil indisponible" description={dataErrorMessage(profile.error)} onRetry={() => void profile.refetch()} />
        ) : null}
        {profile.data ? <DisplayNameForm initial={profile.data.displayName ?? ''} /> : null}
      </Card>

      <ReportLogoSection />

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Affichage et sons</h2>
        <ThemeSwitch value={theme} onChange={setTheme} />
        <ComfortSettings />
      </Card>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Aide</h2>
        <Link className="font-medium text-primary-fg underline underline-offset-4" to="/aide">
          Fonctionnement de Stratéo : audit, score, conseils
        </Link>
      </Card>

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Confidentialité</h2>
        <Link className="font-medium text-primary-fg underline underline-offset-4" to="/confidentialite">
          Règles de confidentialité et d’utilisation
        </Link>
      </Card>

      <DataSection />

      <Card className="flex flex-col gap-4 p-6">
        <h2 className="text-h3 font-medium text-fg">Session</h2>
        <div>
          <Button
            variant="secondary"
            icon={<LogOut aria-hidden className="size-5" />}
            loading={signingOut}
            onClick={async () => {
              setSigningOut(true);
              await gateway.signOut();
            }}
          >
            Se déconnecter
          </Button>
        </div>
      </Card>

      {devTools ? (
        <Card className="flex flex-col gap-3 p-6">
          <h2 className="text-h3 font-medium text-fg">Outils de développement</h2>
          <p className="text-secondary text-fg-muted">Visibles seulement en développement ou dans un build de test.</p>
          <a className="font-medium text-primary-fg underline underline-offset-4" href="/design-system">
            Design System
          </a>
          {LABORATOIRE_ENABLED ? (
            <a className="font-medium text-primary-fg underline underline-offset-4" href={LABORATOIRE_ROUTE}>
              Laboratoire des moteurs (outil interne)
            </a>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
