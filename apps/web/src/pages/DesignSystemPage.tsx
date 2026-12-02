import { FileText, Plus, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  Alert,
  AuditProgress,
  Badge,
  Button,
  Card,
  CardDescription,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
  ScoreGauge,
  Skeleton,
  TextField,
} from '../components/ui';
import { ThemeSwitch } from '../components/theme-switch';
import type { ThemePreference } from '../theme/theme';

const SWATCHES = [
  ['Bleu nuit', '--st-brand-navy'],
  ['Bleu digital', '--st-brand-blue'],
  ['Violet', '--st-brand-violet'],
  ['Menthe', '--st-brand-mint'],
  ['Avertissement', '--st-warning-fill'],
  ['Erreur', '--st-error-fill'],
  ['Fond', '--st-background'],
  ['Surface', '--st-surface'],
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`ds-${title}`}>
      <h2 id={`ds-${title}`} className="text-h2 font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Galerie du Design System (phase 7). Valeurs d'exemple uniquement, aucune donnée réelle. */
export function DesignSystemPage({ theme, onThemeChange }: { theme: ThemePreference; onThemeChange: (t: ThemePreference) => void }) {
  return (
    <main id="contenu" tabIndex={-1} className="mx-auto flex max-w-5xl flex-col gap-10 p-(--st-screen-margin) py-10">
      <header className="flex flex-col gap-3">
        <a href="/" className="text-secondary text-primary-fg underline underline-offset-4">
          ← Retour
        </a>
        <h1 className="text-h1 font-bold">Design System Stratéo</h1>
        <p className="text-fg-muted">
          Composants de référence. Les valeurs affichées sont des exemples de mise au point de l’interface, pas des
          données.
        </p>
        <ThemeSwitch value={theme} onChange={onThemeChange} />
      </header>

      <Section title="Couleurs">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {SWATCHES.map(([name, variable]) => (
            <li key={variable} className="flex items-center gap-3">
              <span className="size-10 rounded-button border border-border" style={{ background: `var(${variable})` }} />
              <span className="text-secondary">{name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typographie">
        <div className="flex flex-col gap-2">
          <p className="text-h1 font-bold">Titre H1 — 32/40</p>
          <p className="text-h2 font-semibold">Titre H2 — 24/32</p>
          <p className="text-h3 font-medium">Titre H3 — 20/28</p>
          <p className="text-body">Texte courant — 16/24</p>
          <p className="text-secondary text-fg-muted">Texte secondaire — 14/20</p>
        </div>
      </Section>

      <Section title="Boutons">
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={<Plus aria-hidden className="size-5" />}>Nouvel audit</Button>
          <Button variant="secondary">Importer des statistiques</Button>
          <Button variant="ghost">Annuler</Button>
          <Button variant="danger">Supprimer l’espace</Button>
          <Button loading>Analyse en cours</Button>
          <Button disabled>Indisponible</Button>
          <Button size="icon" variant="secondary" aria-label="Rechercher">
            <Search aria-hidden className="size-5" />
          </Button>
        </div>
      </Section>

      <Section title="Champs">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Nom de l’entreprise" required placeholder="Ex. : Boutique Wend-Kuuni" help="Tel qu’il apparaît sur vos pages." />
          <TextField label="Lien du profil" type="url" defaultValue="facebook.com/page" error="Saisissez une adresse complète commençant par https://" />
        </div>
      </Section>

      <Section title="Badges">
        <div className="flex flex-wrap gap-2">
          <Badge>Brouillon</Badge>
          <Badge tone="primary">Client</Badge>
          <Badge tone="info">Prospect</Badge>
          <Badge tone="success">Terminé</Badge>
          <Badge tone="warning">Score partiel</Badge>
          <Badge tone="danger">Échec</Badge>
        </div>
      </Section>

      <Section title="Messages">
        <div className="flex flex-col gap-3">
          <Alert title="Données importées vérifiées">Les valeurs extraites ont été validées manuellement.</Alert>
          <Alert tone="success" title="Rapport prêt">Le rapport PDF est disponible dans l’historique.</Alert>
          <Alert tone="warning" title="Couverture limitée">Ajoutez vos statistiques pour fiabiliser le score.</Alert>
          <Alert tone="danger" title="Fichier refusé">Ce fichier dépasse 10 Mo. Compressez-le ou choisissez une capture.</Alert>
          <OfflineBanner />
        </div>
      </Section>

      <Section title="Stratéo Score">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <ScoreGauge score={79.6} coverage={95} status="published" reliability={0.83} />
          </Card>
          <Card>
            <ScoreGauge score={57.5} coverage={62} status="partial" reliability={0.71} />
          </Card>
          <Card>
            <ScoreGauge score={null} coverage={39} status="insufficient_coverage" />
          </Card>
        </div>
      </Section>

      <Section title="Progression d’un audit">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card>
            <AuditProgress status="analyzing" />
          </Card>
          <Card>
            <AuditProgress status="failed" failedStage="scoring" />
          </Card>
        </div>
      </Section>

      <Section title="États">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card>
            <EmptyState
              icon={FileText}
              title="Aucun audit pour ce client"
              description="Importez une capture ou un export de statistiques pour lancer le premier audit."
              action={<Button icon={<Plus aria-hidden className="size-5" />}>Nouvel audit</Button>}
            />
          </Card>
          <Card>
            <ErrorState onRetry={() => undefined} />
          </Card>
          <Card>
            <LoadingState label="Chargement des audits…" />
          </Card>
          <Card className="flex flex-col gap-3">
            <CardTitle>Squelette de chargement</CardTitle>
            <CardDescription>Affiché pendant le chargement d’une liste.</CardDescription>
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
          </Card>
        </div>
      </Section>
    </main>
  );
}
