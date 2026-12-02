import { Archive, ArchiveRestore, ArrowLeft, ExternalLink, FilePlus2, Trash2, UserCheck } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { Alert, Badge, Button, Card, ErrorState, LoadingState, SelectField, TextArea, TextField } from '../components/ui';
import { managesClients } from '../app/navigation';
import { COUNTRIES, countryByCode, TIMEZONES } from '../data/geo';
import { dataErrorMessage } from '../data/messages';
import { useProfile } from '../data/useProfile';
import { useWorkspaceDetail, useWorkspaceMutation } from '../data/useWorkspaceDetail';
import { useSectors } from '../data/useWorkspaces';
import {
  checkProfileUrl,
  handleFromUrl,
  HANDLE_MAX,
  PLATFORMS,
  PROFILE_URL_MAX,
  PROFILE_URL_MESSAGES,
  type Platform,
} from '../data/social';
import {
  AUDIENCE_MAX,
  canManage,
  DESCRIPTION_MAX,
  METRIC_MAX,
  OBJECTIVE_MAX,
  type BusinessProfile,
  type ObjectiveStatus,
  type WorkspaceDetail,
} from '../data/workspace-detail';
import { CITY_MAX, WORKSPACE_NAME_MAX, WORKSPACE_TYPE_LABELS } from '../data/workspaces';
import { BrandKitSection } from '../features/brand/BrandKitSection';
import { DeleteWorkspace } from '../features/account/DeleteWorkspace';
import { PendingAudits } from '../offline/PendingAudits';
import { usePageTitle } from '../hooks/usePageTitle';
import { AUDIT_TYPE_LABELS } from '../audit/draft';
import { useWorkspaceAudits } from '../data/useAudits';
import type { AuditType } from '@strateo/audit-engine';

function Section({ title, children, description }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-h3 font-semibold text-fg">{title}</h2>
        {description ? <p className="text-secondary text-fg-muted">{description}</p> : null}
      </div>
      {children}
    </Card>
  );
}

function MutationFeedback({ success, error, successTitle }: { success: boolean; error: unknown; successTitle: string }) {
  if (error) {
    return (
      <Alert tone="danger" title="Enregistrement impossible">
        {dataErrorMessage(error)}
      </Alert>
    );
  }
  return success ? <Alert tone="success" title={successTitle} /> : null;
}

function IdentitySection({ w, editable }: { w: WorkspaceDetail; editable: boolean }) {
  const [name, setName] = useState(w.name);
  const [error, setError] = useState<string | null>(null);
  const rename = useWorkspaceMutation(w.id, (repo, value: string) => repo.rename(w.id, value));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim();
    if (value.length === 0) return setError('Le nom ne peut pas être vide.');
    if ([...value].length > WORKSPACE_NAME_MAX) return setError(`${WORKSPACE_NAME_MAX} caractères au maximum.`);
    setError(null);
    rename.mutate(value);
  };
  return (
    <Section title="Identité">
      <form noValidate onSubmit={submit} className="flex flex-col gap-3">
        <TextField
          label="Nom"
          maxLength={WORKSPACE_NAME_MAX}
          value={name}
          disabled={!editable}
          onChange={(e) => {
            setName(e.target.value);
            rename.reset();
          }}
          error={error}
        />
        <MutationFeedback success={rename.isSuccess} error={rename.isError ? rename.error : null} successTitle="Nom enregistré" />
        {editable ? (
          <div>
            <Button type="submit" variant="secondary" loading={rename.isPending} disabled={name.trim() === w.name}>
              Enregistrer le nom
            </Button>
          </div>
        ) : null}
      </form>
    </Section>
  );
}

type ProfileForm = Record<keyof BusinessProfile, string>;

const toForm = (p: BusinessProfile | null): ProfileForm => ({
  sectorId: p?.sectorId ?? 'general',
  country: p?.country ?? 'BF',
  city: p?.city ?? '',
  timezone: p?.timezone ?? 'Africa/Ouagadougou',
  description: p?.description ?? '',
  audience: p?.audience ?? '',
  contactEmail: p?.contactEmail ?? '',
  contactPhone: p?.contactPhone ?? '',
  website: p?.website ?? '',
});

function ProfileSection({ w, editable }: { w: WorkspaceDetail; editable: boolean }) {
  const sectors = useSectors();
  const [form, setForm] = useState<ProfileForm>(() => toForm(w.profile));
  const [errors, setErrors] = useState<Partial<Record<keyof BusinessProfile, string>>>({});
  const save = useWorkspaceMutation(w.id, (repo, p: BusinessProfile) => repo.updateProfile(w.id, p));
  const set = (key: keyof ProfileForm) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    save.reset();
  };
  const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const e: Partial<Record<keyof BusinessProfile, string>> = {};
    if ([...form.city.trim()].length > CITY_MAX) e.city = `${CITY_MAX} caractères au maximum.`;
    if ([...form.description].length > DESCRIPTION_MAX) e.description = `${DESCRIPTION_MAX} caractères au maximum.`;
    if ([...form.audience].length > AUDIENCE_MAX) e.audience = `${AUDIENCE_MAX} caractères au maximum.`;
    if (form.contactEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.contactEmail.trim())) {
      e.contactEmail = 'Adresse e-mail invalide.';
    }
    if (form.contactPhone.trim() && !/^\+?[0-9 ().-]{6,30}$/.test(form.contactPhone.trim())) {
      e.contactPhone = 'Numéro invalide : chiffres, espaces et indicatif (+226…) uniquement.';
    }
    if (form.website.trim() && !/^https?:\/\//i.test(form.website.trim())) e.website = 'L’adresse doit commencer par https://.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    save.mutate({
      sectorId: form.sectorId,
      country: form.country,
      city: orNull(form.city),
      timezone: form.timezone,
      description: orNull(form.description),
      audience: orNull(form.audience),
      contactEmail: orNull(form.contactEmail),
      contactPhone: orNull(form.contactPhone),
      website: orNull(form.website),
    });
  };

  return (
    <Section
      title="Profil d’activité"
      description="Ces informations adaptent les audits et les recommandations. Contact professionnel uniquement."
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <fieldset disabled={!editable} className="flex flex-col gap-4">
          <SelectField
            label="Secteur d’activité"
            value={form.sectorId}
            onChange={(e) => set('sectorId')(e.target.value)}
            options={(sectors.data ?? [{ id: form.sectorId, label: form.sectorId }]).map((s) => ({ value: s.id, label: s.label }))}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Pays"
              value={form.country}
              onChange={(e) => {
                set('country')(e.target.value);
                const tz = countryByCode(e.target.value)?.timezone;
                if (tz) set('timezone')(tz);
              }}
              options={COUNTRIES.map((c) => ({ value: c.code, label: c.label }))}
            />
            <TextField
              label="Ville"
              maxLength={CITY_MAX}
              value={form.city}
              onChange={(e) => set('city')(e.target.value)}
              error={errors.city}
            />
          </div>
          <SelectField
            label="Fuseau horaire"
            value={form.timezone}
            onChange={(e) => set('timezone')(e.target.value)}
            options={(TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES]).map((t) => ({ value: t, label: t }))}
          />
          <TextArea
            label="Description de l’activité"
            maxLength={DESCRIPTION_MAX}
            value={form.description}
            onChange={(e) => set('description')(e.target.value)}
            error={errors.description}
            help="Produits ou services, points forts, zone desservie."
          />
          <TextArea
            label="Audience visée"
            rows={3}
            maxLength={AUDIENCE_MAX}
            value={form.audience}
            onChange={(e) => set('audience')(e.target.value)}
            error={errors.audience}
            help="Par exemple : étudiants de Ouagadougou, familles, entreprises."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="E-mail professionnel"
              type="email"
              value={form.contactEmail}
              onChange={(e) => set('contactEmail')(e.target.value)}
              error={errors.contactEmail}
            />
            <TextField
              label="Téléphone professionnel"
              type="tel"
              inputMode="tel"
              value={form.contactPhone}
              onChange={(e) => set('contactPhone')(e.target.value)}
              error={errors.contactPhone}
            />
          </div>
          <TextField
            label="Site Web"
            type="url"
            inputMode="url"
            value={form.website}
            onChange={(e) => set('website')(e.target.value)}
            error={errors.website}
          />
        </fieldset>
        <MutationFeedback success={save.isSuccess} error={save.isError ? save.error : null} successTitle="Profil d’activité enregistré" />
        {editable ? (
          <div>
            <Button type="submit" variant="secondary" loading={save.isPending}>
              Enregistrer le profil
            </Button>
          </div>
        ) : null}
      </form>
    </Section>
  );
}

const OBJECTIVE_STATUS_LABELS: Readonly<Record<ObjectiveStatus, string>> = {
  active: 'En cours',
  achieved: 'Atteint',
  abandoned: 'Abandonné',
};

const numberFormat = new Intl.NumberFormat('fr-FR');
const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

function ObjectivesSection({ w, editable }: { w: WorkspaceDetail; editable: boolean }) {
  const [objective, setObjective] = useState('');
  const [metric, setMetric] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'objective' | 'metric' | 'target', string>>>({});
  const add = useWorkspaceMutation(
    w.id,
    (repo, o: { objective: string; metric: string | null; target: number | null; deadline: string | null }) => repo.addObjective(w.id, o),
  );
  const setStatus = useWorkspaceMutation(w.id, (repo, a: { id: string; status: ObjectiveStatus }) =>
    repo.setObjectiveStatus(w.id, a.id, a.status),
  );
  const remove = useWorkspaceMutation(w.id, (repo, id: string) => repo.deleteObjective(w.id, id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const e: typeof errors = {};
    const text = objective.trim();
    if (text.length === 0) e.objective = 'Décrivez l’objectif.';
    else if ([...text].length > OBJECTIVE_MAX) e.objective = `${OBJECTIVE_MAX} caractères au maximum.`;
    if ([...metric.trim()].length > METRIC_MAX) e.metric = `${METRIC_MAX} caractères au maximum.`;
    // Virgule décimale acceptée ; cible vide = non chiffrée (N/D), jamais 0.
    const parsed = target.trim() === '' ? null : Number(target.trim().replace(/\s/g, '').replace(',', '.'));
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) e.target = 'Indiquez un nombre positif, ou laissez vide.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    add.mutate(
      { objective: text, metric: metric.trim() || null, target: parsed, deadline: deadline || null },
      {
        onSuccess: () => {
          setObjective('');
          setMetric('');
          setTarget('');
          setDeadline('');
        },
      },
    );
  };

  return (
    <Section
      title="Objectifs"
      description="Ce que l’activité veut obtenir de sa présence en ligne ; les recommandations en tiennent compte."
    >
      {w.objectives.length === 0 ? <p className="text-fg-muted">Aucun objectif enregistré.</p> : null}
      <ul className="flex flex-col gap-3">
        {w.objectives.map((o) => (
          <li key={o.id} className="flex flex-col gap-2 rounded-button border border-border p-4">
            <p className="font-medium text-fg">{o.objective}</p>
            <p className="text-secondary text-fg-muted">
              {[
                o.metric ? `Indicateur : ${o.metric}` : null,
                o.target !== null ? `Cible : ${numberFormat.format(o.target)}` : 'Cible non chiffrée',
                o.deadline ? `Échéance : ${dateFormat.format(new Date(`${o.deadline}T00:00:00Z`))}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {editable ? (
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48">
                  <SelectField
                    label={`État de l’objectif « ${o.objective.slice(0, 40)} »`}
                    value={o.status}
                    onChange={(e) => setStatus.mutate({ id: o.id, status: e.target.value as ObjectiveStatus })}
                    options={Object.entries(OBJECTIVE_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 aria-hidden className="size-5" />}
                  onClick={() => remove.mutate(o.id)}
                  aria-label={`Supprimer l’objectif « ${o.objective.slice(0, 40)} »`}
                >
                  Supprimer
                </Button>
              </div>
            ) : (
              <Badge>{OBJECTIVE_STATUS_LABELS[o.status]}</Badge>
            )}
          </li>
        ))}
      </ul>
      {setStatus.isError || remove.isError ? (
        <Alert tone="danger" title="Modification impossible">
          {dataErrorMessage(setStatus.error ?? remove.error)}
        </Alert>
      ) : null}
      {editable ? (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4 border-t border-border pt-4">
          <h3 className="font-semibold text-fg">Ajouter un objectif</h3>
          <TextField
            label="Objectif"
            required
            maxLength={OBJECTIVE_MAX}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            error={errors.objective}
            help="Par exemple : recevoir plus de commandes sur WhatsApp."
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Indicateur"
              maxLength={METRIC_MAX}
              value={metric}
              onChange={(e) => setMetric(e.target.value)}
              error={errors.metric}
              help="Facultatif."
            />
            <TextField
              label="Cible"
              inputMode="decimal"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              error={errors.target}
              help="Facultatif."
            />
            <TextField label="Échéance" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} help="Facultatif." />
          </div>
          <MutationFeedback success={false} error={add.isError ? add.error : null} successTitle="" />
          <div>
            <Button type="submit" variant="secondary" loading={add.isPending}>
              Ajouter l’objectif
            </Button>
          </div>
        </form>
      ) : null}
    </Section>
  );
}

function SocialSection({ w, editable }: { w: WorkspaceDetail; editable: boolean }) {
  const [platform, setPlatform] = useState<Platform>('Facebook');
  const [url, setUrl] = useState('');
  const [handle, setHandle] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'url' | 'handle', string>>>({});
  const add = useWorkspaceMutation(w.id, (repo, a: { platform: Platform; profileUrl: string; handle: string | null }) =>
    repo.addSocialAccount(w.id, a),
  );
  const remove = useWorkspaceMutation(w.id, (repo, id: string) => repo.deleteSocialAccount(w.id, id));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const e: typeof errors = {};
    const check = checkProfileUrl(platform, url);
    if (!check.ok) e.url = PROFILE_URL_MESSAGES[check.reason];
    if ([...handle.trim()].length > HANDLE_MAX) e.handle = `${HANDLE_MAX} caractères au maximum.`;
    setErrors(e);
    if (!check.ok || Object.keys(e).length > 0) return;
    const finalHandle = handle.trim() || handleFromUrl(platform, check.url);
    add.mutate(
      { platform, profileUrl: check.url, handle: finalHandle },
      {
        onSuccess: () => {
          setUrl('');
          setHandle('');
        },
      },
    );
  };

  return (
    <Section
      title="Profils sociaux"
      description="Adresse publique de référence de chaque profil. Stratéo ne la consulte pas automatiquement et ne demande jamais de mot de passe."
    >
      {w.socialAccounts.length === 0 ? <p className="text-fg-muted">Aucun profil enregistré.</p> : null}
      <ul className="flex flex-col gap-3">
        {w.socialAccounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-button border border-border p-4">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="font-medium text-fg">
                {a.platform}
                {a.handle ? ` · ${a.handle}` : ''}
              </span>
              <a
                href={a.profileUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-secondary break-all text-primary-fg underline underline-offset-4"
              >
                {a.profileUrl}
                <ExternalLink aria-hidden className="size-4 shrink-0" />
                <span className="sr-only"> (ouvre un nouvel onglet)</span>
              </a>
            </div>
            {editable ? (
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 aria-hidden className="size-5" />}
                onClick={() => remove.mutate(a.id)}
                aria-label={`Retirer le profil ${a.platform} ${a.handle ?? a.profileUrl}`}
              >
                Retirer
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {remove.isError ? (
        <Alert tone="danger" title="Modification impossible">
          {dataErrorMessage(remove.error)}
        </Alert>
      ) : null}
      {editable ? (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4 border-t border-border pt-4">
          <h3 className="font-semibold text-fg">Ajouter un profil</h3>
          <SelectField
            label="Réseau"
            value={platform}
            onChange={(e) => setPlatform(e.target.value as Platform)}
            options={PLATFORMS.map((p) => ({ value: p, label: p }))}
          />
          <TextField
            label="Adresse du profil"
            type="url"
            inputMode="url"
            required
            maxLength={PROFILE_URL_MAX}
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              add.reset();
            }}
            error={errors.url}
            help="Copiez l’adresse complète, par exemple https://www.instagram.com/votre.compte."
          />
          <TextField
            label="Nom du compte"
            maxLength={HANDLE_MAX}
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            error={errors.handle}
            help="Facultatif, par exemple @votre.compte."
          />
          <MutationFeedback success={false} error={add.isError ? add.error : null} successTitle="" />
          <div>
            <Button type="submit" variant="secondary" loading={add.isPending}>
              Ajouter le profil
            </Button>
          </div>
        </form>
      ) : null}
    </Section>
  );
}

function ActionsBar({ w }: { w: WorkspaceDetail }) {
  const convert = useWorkspaceMutation(w.id, (repo) => repo.convertProspect(w.id));
  const archive = useWorkspaceMutation(w.id, (repo, archived: boolean) => repo.setArchived(w.id, archived));
  if (w.role !== 'owner') return null;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {w.type === 'prospect' && !w.archived ? (
          <Button
            variant="secondary"
            icon={<UserCheck aria-hidden className="size-5" />}
            loading={convert.isPending}
            onClick={() => convert.mutate(undefined)}
          >
            Convertir en client
          </Button>
        ) : null}
        <Button
          variant="secondary"
          icon={w.archived ? <ArchiveRestore aria-hidden className="size-5" /> : <Archive aria-hidden className="size-5" />}
          loading={archive.isPending}
          onClick={() => archive.mutate(!w.archived)}
        >
          {w.archived ? 'Réactiver' : 'Archiver'}
        </Button>
      </div>
      {convert.isError || archive.isError ? (
        <Alert tone="danger" title="Action impossible">
          {dataErrorMessage(convert.error ?? archive.error)}
        </Alert>
      ) : null}
      {convert.isSuccess ? (
        <Alert tone="success" title="Prospect converti en client">
          L’historique de l’espace est conservé.
        </Alert>
      ) : null}
    </div>
  );
}

const scoreFmt = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const auditDate = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });

function AuditsSection({ w }: { w: WorkspaceDetail }) {
  const audits = useWorkspaceAudits(w.id);
  return (
    <Section title="Audits" description="Analyse Stratéo Core à partir des données que vous fournissez ; chaque audit est conservé et comparable.">
      {!w.archived ? (
        <div>
          <Button asChild icon={<FilePlus2 aria-hidden className="size-5" />}>
            <Link to={`/espaces/${w.id}/audits/nouveau`}>Nouvel audit</Link>
          </Button>
        </div>
      ) : null}
      <PendingAudits workspaceId={w.id} />
      {audits.isPending ? <LoadingState label="Chargement des audits…" /> : null}
      {audits.isLoadingError ? (
        <Alert tone="danger" title="Audits indisponibles">
          {dataErrorMessage(audits.error)}
        </Alert>
      ) : null}
      {audits.data && audits.data.length === 0 ? <p className="text-fg-muted">Aucun audit pour cet espace.</p> : null}
      {audits.data && audits.data.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {audits.data.map((a) => (
            <li key={a.id}>
              <Link
                to={`/audits/${a.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-button border border-border px-4 py-3 hover:bg-background"
              >
                <span className="flex flex-col">
                  <span className="font-medium text-fg">
                    {AUDIT_TYPE_LABELS[a.type as AuditType] ?? a.type} · {a.platform ?? 'réseau non précisé'}
                  </span>
                  <span className="text-secondary text-fg-muted">
                    Période du {auditDate.format(new Date(`${a.periodStart}T00:00:00Z`))} au {auditDate.format(new Date(`${a.periodEnd}T00:00:00Z`))}
                  </span>
                </span>
                <span className="font-semibold text-fg">
                  {a.globalScore === null ? 'Score non publié' : `${scoreFmt.format(a.globalScore)} / 100`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

/** Fiche d'un espace : identité, profil d'activité, objectifs, profils sociaux, archivage. */
export function WorkspacePage() {
  const { id = '' } = useParams();
  const detail = useWorkspaceDetail(id);
  const profile = useProfile();
  usePageTitle(detail.data?.name ?? 'Espace');
  const back = managesClients(profile.data?.accountMode) ? { to: '/clients', label: 'Clients' } : { to: '/', label: 'Accueil' };

  if (detail.isPending) return <LoadingState label="Chargement de l’espace…" />;
  if (detail.isLoadingError) {
    return (
      <ErrorState
        titleAs="h1"
        title="Espace indisponible"
        description={dataErrorMessage(detail.error)}
        onRetry={() => void detail.refetch()}
      />
    );
  }
  const w = detail.data;
  const editable = canManage(w);
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link to={back.to} className="inline-flex items-center gap-1 text-secondary text-primary-fg underline underline-offset-4">
          <ArrowLeft aria-hidden className="size-4" /> {back.label}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-h1 font-bold text-fg">{w.name}</h1>
          <Badge tone={w.type === 'prospect' ? 'warning' : 'primary'}>{WORKSPACE_TYPE_LABELS[w.type]}</Badge>
          {w.archived ? <Badge>Archivé</Badge> : null}
        </div>
        <ActionsBar w={w} />
      </div>
      {w.archived ? (
        <Alert tone="warning" title="Espace archivé">
          Il est conservé en lecture seule. Réactivez-le pour le modifier.
        </Alert>
      ) : null}
      <AuditsSection w={w} />
      <IdentitySection key={`id-${w.name}`} w={w} editable={editable} />
      <ProfileSection w={w} editable={editable} />
      <BrandKitSection workspaceId={w.id} workspaceName={w.name} editable={editable} />
      <ObjectivesSection w={w} editable={editable} />
      <SocialSection w={w} editable={editable} />
      <DeleteWorkspace w={w} />
    </div>
  );
}
