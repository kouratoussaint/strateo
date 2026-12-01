import { Alert, Card } from '../components/ui';
import { CONFIG_PROBLEM_MESSAGES, type ConfigProblem } from '../config/supabase-config';
import { usePageTitle } from '../hooks/usePageTitle';

/** Build sans configuration Supabase valide : l'application ne contacte aucun serveur. */
export function ConfigMissingPage({ problem }: { problem: ConfigProblem }) {
  usePageTitle('Configuration requise');
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen place-items-center p-(--st-screen-margin)">
      <Card className="flex w-full max-w-xl flex-col gap-4 p-6">
        <h1 className="text-h2 font-semibold text-fg">Configuration requise</h1>
        <Alert tone="warning" title="Connexion au serveur désactivée">
          {CONFIG_PROBLEM_MESSAGES[problem]}
        </Alert>
        <p className="text-secondary text-fg-muted">
          Renseignez <code>VITE_SUPABASE_URL</code> et <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> (voir{' '}
          <code>.env.example</code>) puis relancez le build. Seule la clé publique est acceptée.
        </p>
      </Card>
    </main>
  );
}
