import { Sparkles } from 'lucide-react';
import { Card, EmptyState, ErrorState, Skeleton } from '../components/ui';
import { dataErrorMessage } from '../data/messages';
import { useProfile } from '../data/useProfile';
import { usePageTitle } from '../hooks/usePageTitle';

/** Accueil connecté. N'annonce que ce qui est disponible ; aucune donnée fictive. */
export function HomePage() {
  usePageTitle('Accueil');
  const profile = useProfile();
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        {profile.isPending ? (
          <Skeleton className="h-9 w-64" />
        ) : (
          <h1 className="text-h1 font-bold text-fg">
            {profile.data?.displayName ? `Bonjour ${profile.data.displayName}` : 'Bonjour'}
          </h1>
        )}
        <p className="text-fg-muted">Votre stratégie digitale, intelligemment.</p>
      </div>
      {profile.isError ? (
        <ErrorState titleAs="h2" title="Profil indisponible" description={dataErrorMessage(profile.error)} onRetry={() => void profile.refetch()} />
      ) : null}
      <Card className="p-2">
        <EmptyState
          icon={Sparkles}
          titleAs="h2"
          title="Votre compte est actif"
          description="La création de votre espace, l’import de vos données et les premiers audits seront ouverts dans les prochaines versions de test."
        />
      </Card>
    </div>
  );
}
