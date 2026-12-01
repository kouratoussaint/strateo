import { Link } from 'react-router';
import { Button, Card, EmptyState } from '../components/ui';
import { usePageTitle } from '../hooks/usePageTitle';

export function NotFoundPage() {
  usePageTitle('Page introuvable');
  return (
    <main id="contenu" tabIndex={-1} className="grid min-h-screen place-items-center p-(--st-screen-margin)">
      <Card className="w-full max-w-md p-2">
        <EmptyState
          titleAs="h1"
          title="Page introuvable"
          description="L’adresse demandée n’existe pas ou n’est plus disponible."
          action={
            <Button asChild>
              <Link to="/">Retour à l’accueil</Link>
            </Button>
          }
        />
      </Card>
    </main>
  );
}
