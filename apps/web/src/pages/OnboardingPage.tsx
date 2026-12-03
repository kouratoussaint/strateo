import { Briefcase, Building2, Clapperboard, Users, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { Button, Card, ErrorState, LoadingState } from '../components/ui';
import { dataErrorMessage } from '../data/messages';
import { ACCOUNT_MODE_LABELS, type AccountMode } from '../data/profiles';
import { useProfile } from '../data/useProfile';
import { useCompleteOnboarding } from '../data/useWorkspaces';
import { SpaceForm } from '../features/workspaces/SpaceForm';
import { usePageTitle } from '../hooks/usePageTitle';
import { BrandPanel } from './auth/BrandPanel';
import { cn } from '../lib/cn';

const MODES: readonly { mode: AccountMode; icon: LucideIcon; description: string }[] = [
  { mode: 'business', icon: Building2, description: 'Vous auditez et améliorez la présence en ligne de votre propre activité.' },
  { mode: 'creator', icon: Clapperboard, description: 'Vous développez votre audience et vos contenus en tant que créateur.' },
  { mode: 'smm', icon: Users, description: 'Vous gérez les réseaux sociaux de plusieurs clients, chacun dans un espace isolé.' },
  { mode: 'agency', icon: Briefcase, description: 'Version simplifiée : portefeuille de clients, comme un Social Media Manager.' },
];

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

function SpaceStep({ mode, onBack }: { mode: AccountMode; onBack: () => void }) {
  const complete = useCompleteOnboarding();
  const clients = forClients(mode);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-fg-muted">
        {clients
          ? 'Ajoutez votre premier client. Chaque client dispose d’un espace isolé ; vous pourrez en ajouter d’autres ensuite.'
          : 'Créez l’espace de votre activité. Ces informations servent à adapter les audits et les recommandations.'}
      </p>
      <SpaceForm
        clients={clients}
        ownType={mode === 'creator' ? 'creator' : 'business'}
        nameLabel={clients ? 'Nom du client' : mode === 'creator' ? 'Nom de créateur ou de la chaîne' : 'Nom de l’activité'}
        submitLabel={clients ? 'Ajouter le client' : 'Créer mon espace'}
        pending={complete.isPending}
        error={complete.isError ? complete.error : null}
        onSubmit={(workspace) => complete.mutate({ mode, workspace })}
        secondaryAction={
          <Button variant="ghost" onClick={onBack} disabled={complete.isPending}>
            Retour
          </Button>
        }
      />
    </div>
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
  if (profile.isLoadingError) {
    return (
      <main id="contenu" tabIndex={-1} className="p-(--st-screen-margin)">
        <ErrorState titleAs="h1" title="Compte indisponible" description={dataErrorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      </main>
    );
  }
  // Accueil déjà terminé : retour à l'application.
  if (profile.data.accountMode !== null) return <Navigate to="/" replace />;

  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen grid-cols-1 gap-8 p-(--st-screen-margin) py-10 lg:grid-cols-2 lg:p-8">
      <BrandPanel />
      <div className="motion-enter mx-auto flex w-full max-w-xl flex-col gap-6 self-center">
        <div className="flex items-center gap-3 lg:hidden">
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
