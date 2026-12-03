import { IconTile } from '../components/visual';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { StatGrid } from '../components/stats';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, LoadingState, Skeleton, TextField } from '../components/ui';
import { AI_DAILY_LIMIT_MAX, VERSION_KEYS, VERSION_PATTERN, type AiModelSetting, type AppVersions, type VersionKey } from '../data/admin';
import { dataErrorMessage } from '../data/messages';
import { useAdminOverview, useIsAdmin, useSetAiModel, useSetFeatureFlag, useSetVersions } from '../data/useAdmin';
import { usePageTitle } from '../hooks/usePageTitle';

const WORKSPACE_TYPES: Readonly<Record<string, string>> = {
  business: 'Entreprises',
  creator: 'Créateurs',
  client: 'Clients',
  prospect: 'Prospects',
};

const AI_OUTCOMES: Readonly<Record<string, string>> = {
  success: 'Réussis',
  cache_hit: 'Servis depuis le cache',
  quota_exceeded: 'Quota atteint',
  consent_missing: 'Consentement absent',
  invalid_output: 'Réponse invalide',
  error: 'Erreur',
  timeout: 'Délai dépassé',
};

const VERSION_LABELS: Readonly<Record<VersionKey, string>> = {
  android_min: 'Android : version minimale',
  android_latest: 'Android : dernière version',
  web_min: 'Web : version minimale',
};

const fr = (n: number) => n.toLocaleString('fr-FR');
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-(--st-card-padding)">
      <div className="flex flex-col gap-1">
        <h2 className="text-h2 font-semibold text-fg">{title}</h2>
        {description ? <p className="text-secondary text-fg-muted">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

function Counts({ label, counts, labels = {} }: { label: string; counts: Readonly<Record<string, number>>; labels?: Readonly<Record<string, string>> }) {
  const entries = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium text-fg">{label}</h3>
      {entries.length === 0 ? (
        <p className="text-secondary text-fg-muted">Aucun sur la période.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-fg">
          {entries.map(([k, n]) => (
            <li key={k}>
              {labels[k] ?? k} : <strong>{fr(n)}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Administration de la plateforme (ADR-0038) : comptages, quotas de l'IA, erreurs, versions et fonctions. Réservée aux
 * comptes désignés par le propriétaire ; aucune identité ni aucun contenu n'y figure.
 */
export function AdminPage() {
  usePageTitle('Administration');
  const isAdmin = useIsAdmin();
  const overview = useAdminOverview(isAdmin.data === true);
  const setFlag = useSetFeatureFlag();

  if (isAdmin.isPending) return <LoadingState label="Vérification de l’accès…" />;
  if (isAdmin.data !== true) {
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Card className="p-2">
          <EmptyState
            icon={ShieldAlert}
            titleAs="h1"
            title="Accès réservé"
            description="L’administration est réservée aux comptes désignés par le propriétaire de la plateforme."
          />
        </Card>
      </div>
    );
  }

  const o = overview.data;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 text-h1 font-semibold text-fg">
          <IconTile icon={ShieldCheck} tone="mint" size="lg" />
          Administration
        </h1>
        <p className="text-fg-muted">
          Comptages seulement : aucune identité ni aucun contenu. Chaque modification est journalisée.
          {o?.generatedAt ? ` Données du ${dateTime.format(new Date(o.generatedAt))}.` : ''}
        </p>
      </div>
      {overview.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {overview.isLoadingError ? (
        <ErrorState titleAs="h2" title="Vue d’ensemble indisponible" description={dataErrorMessage(overview.error)} onRetry={() => void overview.refetch()} />
      ) : null}
      {o ? (
        <>
          <Section title="Vue d’ensemble">
            <StatGrid
              items={[
                { label: 'Comptes', value: fr(o.users.total), hint: `${fr(o.users.new30d)} nouveaux sur 30 jours` },
                {
                  label: 'Espaces actifs',
                  value: fr(o.workspaces.active),
                  hint:
                    Object.entries(o.workspaces.byType)
                      .map(([t, n]) => `${WORKSPACE_TYPES[t] ?? t} : ${fr(n)}`)
                      .join(' · ') || undefined,
                },
                { label: 'Espaces archivés', value: fr(o.workspaces.archived) },
                { label: 'Audits terminés', value: fr(o.audits.total), hint: `${fr(o.audits.last30d)} sur 30 jours` },
                { label: 'Plans d’action actifs', value: fr(o.plans.active) },
                { label: 'Tâches', value: fr(o.plans.tasksOpen), hint: `ouvertes · ${fr(o.plans.tasksDone)} faites` },
              ]}
            />
          </Section>

          <Section
            title="Quotas de l’IA"
            description="Un modèle n’agit que si sa clé est configurée côté serveur. Le quota quotidien (0 = aucun appel) maintient l’usage dans l’offre gratuite."
          >
            {o.ai.models.length === 0 ? (
              <p className="text-fg-muted">Aucun modèle déclaré : le mode Core (sans IA) est utilisé.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {o.ai.models.map((m) => (
                  <ModelRow key={`${m.id}-${m.enabled}-${m.dailyLimit}`} model={m} />
                ))}
              </ul>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Counts
                label="Usage du jour"
                counts={Object.fromEntries(o.ai.usageToday.map((u) => [u.provider, u.used]))}
              />
              <Counts label="Appels sur 30 jours" counts={o.ai.outcomes30d} labels={AI_OUTCOMES} />
            </div>
          </Section>

          <Section title="Erreurs" description="Sur 30 jours, sauf mention contraire.">
            <StatGrid
              items={[
                { label: 'Appels d’IA en échec', value: fr(o.errors.ai30d), hint: 'erreur, délai dépassé ou réponse invalide' },
                { label: 'Suppressions en échec', value: fr(o.errors.deletionsFailed), hint: 'au total' },
                { label: 'Suppressions en attente', value: fr(o.errors.deletionsPending), hint: 'depuis plus d’un jour' },
                { label: 'Audits inachevés', value: fr(o.audits.unfinished), hint: 'depuis plus d’un jour' },
              ]}
            />
            <Counts label="Événements de sécurité" counts={o.errors.security30d} />
          </Section>

          <Section title="Versions" description="Versions du moteur et du référentiel des audits enregistrés sur 30 jours, et versions publiées des applications.">
            {o.versions.engines30d.length === 0 ? (
              <p className="text-fg-muted">Aucun audit sur la période.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left">
                  <caption className="sr-only">Versions des audits récents</caption>
                  <thead>
                    <tr className="border-b border-border text-secondary text-fg-muted">
                      <th scope="col" className="py-1 pr-3 font-medium">Moteur</th>
                      <th scope="col" className="py-1 pr-3 font-medium">Référentiel</th>
                      <th scope="col" className="py-1 pr-3 font-medium">Audits</th>
                    </tr>
                  </thead>
                  <tbody>
                    {o.versions.engines30d.map((e) => (
                      <tr key={`${e.engineVersion}-${e.frameworkVersion}`} className="border-b border-border text-fg">
                        <td className="py-1 pr-3">{e.engineVersion}</td>
                        <td className="py-1 pr-3">{e.frameworkVersion}</td>
                        <td className="py-1 pr-3">{fr(e.audits)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <VersionsForm current={o.versions.settings} />
          </Section>

          <Section
            title="Fonctions"
            description="Fonctions prévues dans les versions suivantes. Une fonction activée n’apparaît que lorsqu’elle est livrée et testée."
          >
            {setFlag.error ? (
              <Alert tone="danger" title="Modification impossible">
                {dataErrorMessage(setFlag.error)}
              </Alert>
            ) : null}
            <ul className="flex flex-col gap-3">
              {o.flags.map((f) => (
                <li key={f.key} className="flex items-start gap-3">
                  <input
                    id={`flag-${f.key}`}
                    type="checkbox"
                    className="mt-1 size-5 accent-(--st-primary)"
                    checked={f.enabled}
                    disabled={setFlag.isPending}
                    onChange={(e) => setFlag.mutate({ key: f.key, enabled: e.target.checked })}
                  />
                  <label htmlFor={`flag-${f.key}`} className="flex flex-col">
                    <span className="font-medium text-fg">{f.description}</span>
                    <span className="text-secondary text-fg-muted">
                      {f.key} · {f.enabled ? 'activée' : 'désactivée'}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </Section>
        </>
      ) : null}
    </div>
  );
}

function ModelRow({ model }: { model: AiModelSetting }) {
  const save = useSetAiModel();
  const [enabled, setEnabled] = useState(model.enabled);
  const [limit, setLimit] = useState(String(model.dailyLimit));
  const value = Number(limit);
  const invalid = !/^\d+$/.test(limit.trim()) || value > AI_DAILY_LIMIT_MAX;
  return (
    <li className="flex flex-col gap-3 rounded-button border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">{model.model}</span>
        <span className="text-secondary text-fg-muted">
          {model.provider} · {model.id}
        </span>
        {model.reusesCustomerData ? <Badge tone="warning">Données réutilisées par le fournisseur</Badge> : null}
      </div>
      {model.notes ? <p className="text-secondary text-fg-muted">{model.notes}</p> : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-5 accent-(--st-primary)" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span className="text-fg">Activé</span>
        </label>
        <TextField
          label={`Quota quotidien (${model.model})`}
          inputMode="numeric"
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          error={invalid ? `Entier de 0 à ${fr(AI_DAILY_LIMIT_MAX)}.` : undefined}
        />
        <Button
          variant="secondary"
          disabled={invalid || save.isPending}
          onClick={() => save.mutate({ id: model.id, enabled, dailyLimit: value })}
        >
          Enregistrer
        </Button>
      </div>
      {save.error ? (
        <Alert tone="danger" title="Modification impossible">
          {dataErrorMessage(save.error)}
        </Alert>
      ) : null}
    </li>
  );
}

function VersionsForm({ current }: { current: AppVersions }) {
  const save = useSetVersions();
  const [values, setValues] = useState<Record<VersionKey, string>>(
    () => Object.fromEntries(VERSION_KEYS.map((k) => [k, current[k] ?? ''])) as Record<VersionKey, string>,
  );
  const errors = Object.fromEntries(
    VERSION_KEYS.map((k) => [k, values[k].trim() !== '' && !VERSION_PATTERN.test(values[k].trim()) ? 'Format attendu : X.Y.Z (par exemple 1.0.0).' : undefined]),
  ) as Record<VersionKey, string | undefined>;
  const invalid = VERSION_KEYS.some((k) => errors[k]);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        save.mutate(Object.fromEntries(VERSION_KEYS.filter((k) => values[k].trim() !== '').map((k) => [k, values[k].trim()])) as AppVersions);
      }}
    >
      <h3 className="font-medium text-fg">Versions publiées des applications</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {VERSION_KEYS.map((k) => (
          <TextField
            key={k}
            label={VERSION_LABELS[k]}
            value={values[k]}
            onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            error={errors[k]}
            help="Vide = non publiée."
          />
        ))}
      </div>
      {save.error ? (
        <Alert tone="danger" title="Modification impossible">
          {dataErrorMessage(save.error)}
        </Alert>
      ) : null}
      {save.isSuccess ? (
        <Alert tone="success" title="Versions enregistrées">
          Les applications pourront inviter à se mettre à jour.
        </Alert>
      ) : null}
      <div>
        <Button type="submit" disabled={invalid || save.isPending}>
          Enregistrer les versions
        </Button>
      </div>
    </form>
  );
}
