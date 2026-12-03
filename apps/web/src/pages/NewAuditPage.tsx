import { IconTile } from '../components/visual';
import { runCoreAudit, type CoreAuditResult } from '@strateo/audit-engine';
import { POST_FORMATS, type PostFormat } from '@strateo/analytics-engine';
import { ArrowLeft, ClipboardPlus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  applyAccountImport,
  applyPdfTexts,
  AUDIT_TYPE_LABELS,
  DRAFT_AUDIT_TYPES,
  editedAccount,
  editedPosts,
  editedProfile,
  emptyDraft,
  emptyPost,
  PROFILE_FLAGS,
  PROFILE_TEXT_FIELDS,
  toAuditData,
  OBJECTIVE_FIELDS,
  OBJECTIVE_TYPES,
  TEXT_TYPES,
  undatedPosts,
  validateDraft,
  VISUAL_TYPES,
  type AuditDraft,
  type DraftAuditType,
  type DraftIssue,
  type DraftSource,
  type ImageDraft,
  type ProfileFlag,
  type ProfileTextField,
  type TriState,
} from '../audit/draft';
import { regionsSummary } from '../audit/text-regions';
import { describeReasons } from '../audit/describe';
import { DIMENSION_LABELS, FRAMEWORK } from '../audit/framework';
import { PRIORITY_LABELS, PRIORITY_TONES } from '../audit/labels';
import { toSavePayload } from '../audit/payload';
import { addDays, todayIn } from '../audit/time';
import { Alert, Badge, Button, Card, ErrorState, LoadingState, ScoreGauge, SelectField, TextArea, TextField } from '../components/ui';
import { dataErrorMessage } from '../data/messages';
import { PLATFORMS, type Platform } from '../data/social';

import { useWorkspaceDetail } from '../data/useWorkspaceDetail';
import { canManage, type WorkspaceDetail } from '../data/workspace-detail';
import { ImportPosts } from '../features/imports/ImportPosts';
import { ImportAccountStats } from '../features/imports/ImportAccountStats';
import { ImportPdfTexts } from '../features/imports/ImportPdfTexts';
import { AuditImages } from '../features/audit/AuditImages';
import { EMPTY_SEARCH, ProfileSearch, type ProfileSearchMemory } from '../features/audit/ProfileSearch';
import { applyFacebookRead, applySocialRead, type SocialImportSummary } from '../audit/social-import';
import { useBrandKit } from '../data/useBrand';
import { useSaveAuditOrQueue } from '../offline/useOutbox';
import { useSound } from '../settings/PreferencesContext';
import { usePageTitle } from '../hooks/usePageTitle';

const TEXT_LABELS: Readonly<Record<ProfileTextField, { label: string; help?: string; multiline?: boolean }>> = {
  name: { label: 'Nom affiché du profil' },
  bio: { label: 'Bio ou description', multiline: true },
  category: { label: 'Catégorie' },
  contactText: { label: 'Coordonnées visibles', help: 'Téléphone, WhatsApp, e-mail tels qu’ils apparaissent.' },
  location: { label: 'Adresse ou localisation' },
  hours: { label: 'Horaires' },
  links: { label: 'Liens du profil', help: 'Un lien par ligne ou séparés par des espaces.', multiline: true },
};

const FLAG_LABELS: Readonly<Record<ProfileFlag, string>> = {
  photoPresent: 'Photo de profil',
  coverPresent: 'Photo de couverture',
  servicesDescribed: 'Produits ou services décrits',
  catalogPresent: 'Catalogue ou boutique',
  reviewsPresent: 'Avis clients visibles',
  faqPresent: 'Questions fréquentes ou réponses rapides',
  conversionPathPresent: 'Moyen de commander ou réserver',
};

const FORMAT_LABELS: Readonly<Record<PostFormat, string>> = {
  image: 'Image',
  carousel: 'Carrousel',
  video: 'Vidéo',
  reel: 'Reel ou vidéo courte',
  story: 'Story',
  text: 'Texte',
  link: 'Lien',
  other: 'Autre',
};

const TRI_LABELS: Readonly<Record<TriState, string>> = { yes: 'Oui', no: 'Non', unknown: 'Non relevé' };

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-6">
      <h2 className="text-h3 font-semibold text-fg">{title}</h2>
      {children}
    </Card>
  );
}

function issueFor(issues: readonly DraftIssue[], field: string): string | undefined {
  return issues.find((i) => i.field === field)?.message;
}

let postSeq = 0;

type WizardStep = 1 | 2 | 3 | 4;

/** Repère d'une étape dans l'historique du navigateur (ADR-0049) : assistant, profondeur, étape. */
type StepMark = { readonly strateoAudit?: string; readonly strateoDepth?: number; readonly strateoStep?: number };

/**
 * Étapes de l'assistant inscrites dans l'historique du navigateur (ADR-0049) : le bouton Retour du navigateur, comme
 * « Retour » à l'écran, ramène à l'étape affichée juste avant, sans perdre la saisie ; depuis la première étape, il
 * quitte l'assistant. Après l'enregistrement, les étapes sont retirées de l'historique.
 */
function useWizardHistory() {
  const wizard = useId();
  const [step, setStep] = useState<WizardStep>(1);
  const depth = useRef(0);
  const afterPop = useRef<(() => void) | null>(null);
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const mark = (event.state ?? {}) as StepMark;
      const mine = mark.strateoAudit === wizard;
      depth.current = mine ? (mark.strateoDepth ?? 0) : 0;
      const next = afterPop.current;
      if (next) {
        afterPop.current = null;
        next();
        return;
      }
      const s = mine ? mark.strateoStep : undefined;
      setStep(s === 2 || s === 3 || s === 4 ? s : 1);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [wizard]);
  return {
    step,
    goTo(next: WizardStep) {
      depth.current += 1;
      const current = (window.history.state ?? {}) as object;
      window.history.pushState({ ...current, strateoAudit: wizard, strateoDepth: depth.current, strateoStep: next } satisfies StepMark, '');
      setStep(next);
    },
    back() {
      if (depth.current > 0) window.history.back();
    },
    /** Quitte l'assistant : ses étapes sont retirées de l'historique avant d'aller ailleurs. */
    leave(go: () => void) {
      if (depth.current === 0) {
        go();
        return;
      }
      afterPop.current = go;
      window.history.go(-depth.current);
    },
  };
}

function Editor({ w }: { w: WorkspaceDetail }) {
  const tz = w.profile?.timezone ?? 'Africa/Ouagadougou';
  const today = todayIn(tz);
  const navigate = useNavigate();
  const [draft, setDraft] = useState<AuditDraft>(() =>
    emptyDraft({
      type: w.type === 'prospect' ? 'prospect' : 'full',
      platform: w.socialAccounts[0]?.platform ?? '',
      periodStart: addDays(today, -29),
      periodEnd: today,
    }),
  );
  const wizard = useWizardHistory();
  // Résultat de l'analyse, valable seulement pour le brouillon analysé (toute modification l'écarte).
  const [analysis, setAnalysis] = useState<{ draft: AuditDraft; result: CoreAuditResult; sources: DraftSource[] } | null>(null);
  const current = analysis && analysis.draft === draft ? analysis : null;
  const step: WizardStep = wizard.step === 4 && !current ? 3 : wizard.step;
  // Recherche d'un profil gardée quand on revient à la première étape (ADR-0049).
  const [search, setSearch] = useState<ProfileSearchMemory>(EMPTY_SEARCH);
  const [issues, setIssues] = useState<DraftIssue[]>([]);
  const [engineError, setEngineError] = useState<string | null>(null);
  // Données lues par l'API officielle du réseau (ADR-0048), annoncées à la vérification.
  const [imported, setImported] = useState<SocialImportSummary | null>(null);
  const update = (patch: Partial<AuditDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const accounts = w.socialAccounts.filter((a) => draft.platform === '' || a.platform === draft.platform);
  // Kit de marque de l'espace (ADR-0033) : couleurs de référence des visuels et contexte de marque de l'audit.
  const kit = useBrandKit(w.id).data ?? null;
  const brandColors = kit?.palette ?? [];

  const analyse = () => {
    const found = validateDraft(draft);
    setIssues(found);
    if (found.length > 0) return;
    try {
      const { data, sources } = toAuditData(draft, {
        sector: w.profile?.sectorId ?? null,
        brand: kit ? { name: kit.brandName, colors: kit.palette, fonts: kit.fonts } : null,
        timezone: tz,
        newId: () => crypto.randomUUID(),
        nowIso: new Date().toISOString(),
      });
      setAnalysis({ draft, result: runCoreAudit(FRAMEWORK, data), sources });
      wizard.goTo(4);
    } catch {
      setEngineError('Les données saisies n’ont pas pu être analysées. Vérifiez les valeurs puis réessayez.');
    }
  };

  const setText = (f: ProfileTextField, patch: Partial<{ value: string; absent: boolean }>) =>
    update({ profile: { ...editedProfile(draft.profile), text: { ...draft.profile.text, [f]: { ...draft.profile.text[f], ...patch } } } });

  if (step === 4 && current) {
    return (
      <Preview
        w={w}
        {...current}
        onBack={() => wizard.goTo(2)}
        onSaved={(id) => wizard.leave(() => void navigate(`/audits/${id}`, { replace: true }))}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-secondary text-fg-muted">Étape {step} sur 4</p>
      {step === 1 ? (
        <Step title="Audit automatique : trouver le profil">
          <ProfileSearch
            platform={draft.platform}
            periodStart={draft.periodStart}
            periodEnd={draft.periodEnd}
            memory={search}
            onMemory={setSearch}
            onRead={(read) => {
              const { draft: next, summary } = applySocialRead(draft, read, tz);
              setDraft(next);
              setImported(summary);
              setIssues([]);
              wizard.goTo(3);
            }}
            onFacebookRead={(read) => {
              const { draft: next, summary } = applyFacebookRead(draft, read, tz);
              setDraft(next);
              setImported(summary);
              setIssues([]);
              wizard.goTo(3);
            }}
          />
        </Step>
      ) : null}
      {step === 1 ? (
        <Step title="Paramètres de l’audit">
          <SelectField
            label="Type d’audit"
            value={draft.type}
            onChange={(e) => update({ type: e.target.value as DraftAuditType })}
            options={DRAFT_AUDIT_TYPES.map((t) => ({ value: t, label: AUDIT_TYPE_LABELS[t] }))}
            help={draft.type === 'prospect' ? 'Uniquement des données professionnelles publiques et autorisées.' : undefined}
          />
          <SelectField
            label="Réseau"
            value={draft.platform}
            onChange={(e) => update({ platform: e.target.value as Platform | '', accountId: null })}
            options={[{ value: '', label: 'Non précisé (pondération générale)' }, ...PLATFORMS.map((p) => ({ value: p, label: p }))]}
          />
          {accounts.length > 0 ? (
            <SelectField
              label="Profil analysé"
              value={draft.accountId ?? ''}
              onChange={(e) => update({ accountId: e.target.value || null })}
              options={[{ value: '', label: 'Non lié à un profil enregistré' }, ...accounts.map((a) => ({ value: a.id, label: `${a.platform} · ${a.handle ?? a.profileUrl}` }))]}
            />
          ) : null}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Début de la période" type="date" required value={draft.periodStart} onChange={(e) => update({ periodStart: e.target.value })} />
            <TextField
              label="Fin de la période"
              type="date"
              required
              value={draft.periodEnd}
              onChange={(e) => update({ periodEnd: e.target.value })}
              error={issueFor(issues, 'period')}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={() => wizard.goTo(2)}>Continuer</Button>
          </div>
        </Step>
      ) : null}

      {step === 2 ? (
        <>
          {TEXT_TYPES.has(draft.type) ? (
            <Step title="Textes d’un PDF ou d’une capture">
              <ImportPdfTexts
                periodStart={draft.periodStart}
                periodEnd={draft.periodEnd}
                onUse={(choice) => setDraft((d) => applyPdfTexts(d, choice, () => `pdf-${++postSeq}`))}
              />
            </Step>
          ) : null}
          <Step title="Profil">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-(--st-primary)"
                checked={draft.profile.enabled}
                onChange={(e) => update({ profile: { ...draft.profile, enabled: e.target.checked } })}
              />
              <span className="text-fg">J’ai relevé le profil</span>
            </label>
            {draft.profile.enabled ? (
              <>
                <p className="text-secondary text-fg-muted">
                  Laissez vide ce que vous n’avez pas relevé (N/D, jamais compté comme 0). Cochez « Absent du profil » si l’élément manque
                  vraiment.
                </p>
                <SelectField
                  label="Origine des informations"
                  value={draft.profile.source}
                  onChange={(e) => update({ profile: { ...draft.profile, source: e.target.value as 'manual_entry' | 'screenshot' | 'api' } })}
                  options={[
                    { value: 'manual_entry', label: 'Saisie à partir du profil' },
                    { value: 'screenshot', label: 'Relevé sur une capture d’écran' },
                    // Profil lu par l'API officielle (ADR-0048) : proposé seulement tant que la lecture n'a pas été modifiée.
                    ...(draft.profile.source === 'api' ? [{ value: 'api', label: 'Lu par l’API officielle du réseau' }] : []),
                  ]}
                />
                {PROFILE_TEXT_FIELDS.map((f) => {
                  const cfg = TEXT_LABELS[f];
                  const c = draft.profile.text[f];
                  const Field = cfg.multiline ? TextArea : TextField;
                  return (
                    <div key={f} className="flex flex-col gap-2">
                      <Field
                        label={cfg.label}
                        help={cfg.help}
                        value={c.value}
                        disabled={c.absent}
                        rows={cfg.multiline ? 3 : undefined}
                        onChange={(e: { target: { value: string } }) => setText(f, { value: e.target.value })}
                      />
                      <label className="flex items-center gap-2 text-secondary text-fg">
                        <input type="checkbox" className="size-5 accent-(--st-primary)" checked={c.absent} onChange={(e) => setText(f, { absent: e.target.checked })} />
                        {cfg.label} : absent du profil
                      </label>
                    </div>
                  );
                })}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {PROFILE_FLAGS.map((f) => (
                    <SelectField
                      key={f}
                      label={FLAG_LABELS[f]}
                      value={draft.profile.flags[f]}
                      onChange={(e) => update({ profile: { ...editedProfile(draft.profile), flags: { ...draft.profile.flags, [f]: e.target.value as TriState } } })}
                      options={(['unknown', 'yes', 'no'] as const).map((t) => ({ value: t, label: TRI_LABELS[t] }))}
                    />
                  ))}
                </div>
              </>
            ) : null}
          </Step>

          <Step title="Statistiques du compte sur la période">
            <ImportAccountStats
              periodStart={draft.periodStart}
              periodEnd={draft.periodEnd}
              onImport={(values, label) => setDraft((d) => applyAccountImport(d, values, label))}
            />
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-(--st-primary)"
                checked={draft.account.enabled}
                onChange={(e) => update({ account: { ...draft.account, enabled: e.target.checked } })}
              />
              <span className="text-fg">J’ai les statistiques du compte</span>
            </label>
            {draft.account.enabled ? (
              <>
                <SelectField
                  label="Origine des statistiques"
                  value={draft.account.source}
                  onChange={(e) => update({ account: { ...draft.account, source: e.target.value as 'manual_entry' | 'export' | 'api' } })}
                  options={[
                    { value: 'manual_entry', label: 'Recopiées depuis le tableau de bord du réseau' },
                    { value: 'export', label: 'Export officiel du réseau' },
                    // Abonnés lus par l'API officielle (ADR-0048) : proposé seulement tant que la lecture n'a pas été modifiée.
                    ...(draft.account.source === 'api' ? [{ value: 'api', label: 'Lues par l’API officielle du réseau' }] : []),
                  ]}
                />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {(
                    [
                      ['followersStart', 'Abonnés au début'],
                      ['followersEnd', 'Abonnés à la fin'],
                      ['reach', 'Portée (comptes touchés)'],
                      ['interactions', 'Interactions totales'],
                    ] as const
                  ).map(([f, label]) => (
                    <TextField
                      key={f}
                      label={label}
                      inputMode="decimal"
                      value={draft.account[f]}
                      onChange={(e) => update({ account: { ...editedAccount(draft.account), [f]: e.target.value } })}
                      error={issueFor(issues, `account.${f}`)}
                      help="Vide = non relevé."
                    />
                  ))}
                </div>
              </>
            ) : null}
          </Step>

          <Step title="Publications de la période">
            <ImportPosts
              periodStart={draft.periodStart}
              periodEnd={draft.periodEnd}
              existing={draft.posts.items.length}
              onImport={(items, label, complete) =>
                update({ posts: { enabled: true, source: 'export', complete, items, importLabel: label } })
              }
            />
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-(--st-primary)"
                checked={draft.posts.enabled}
                onChange={(e) => update({ posts: { ...draft.posts, enabled: e.target.checked } })}
              />
              <span className="text-fg">Je saisis des publications</span>
            </label>
            {draft.posts.enabled ? (
              <>
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 accent-(--st-primary)"
                    checked={draft.posts.complete}
                    onChange={(e) => update({ posts: { ...draft.posts, complete: e.target.checked } })}
                  />
                  <span className="text-fg">
                    Toutes les publications de la période sont saisies
                    <span className="block text-secondary text-fg-muted">
                      Sinon, il s’agit d’un échantillon : la fréquence et la régularité restent non disponibles.
                    </span>
                  </span>
                </label>
                <ol className="flex flex-col gap-4">
                  {draft.posts.items.map((p, i) => {
                    const set = (patch: Partial<typeof p>) =>
                      update({ posts: { ...editedPosts(draft.posts), items: draft.posts.items.map((x) => (x.key === p.key ? { ...x, ...patch } : x)) } });
                    return (
                      <li key={p.key} className="flex flex-col gap-3 rounded-button border border-border p-4">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold text-fg">Publication {i + 1}</h3>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Trash2 aria-hidden className="size-5" />}
                            aria-label={`Retirer la publication ${i + 1}`}
                            onClick={() => update({ posts: { ...editedPosts(draft.posts), items: draft.posts.items.filter((x) => x.key !== p.key) } })}
                          >
                            Retirer
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <TextField label={`Date (publication ${i + 1})`} type="date" value={p.date} onChange={(e) => set({ date: e.target.value })} error={issueFor(issues, `posts.${i}.date`)} />
                          <TextField label={`Heure (publication ${i + 1})`} type="time" value={p.time} onChange={(e) => set({ time: e.target.value })} />
                          <SelectField
                            label={`Format (publication ${i + 1})`}
                            value={p.format}
                            onChange={(e) => set({ format: e.target.value as PostFormat })}
                            options={POST_FORMATS.map((f) => ({ value: f, label: FORMAT_LABELS[f] }))}
                          />
                        </div>
                        <TextArea label={`Légende (publication ${i + 1})`} rows={3} value={p.caption} onChange={(e) => set({ caption: e.target.value })} />
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                          {(
                            [
                              ['reactions', 'Réactions'],
                              ['comments', 'Commentaires'],
                              ['shares', 'Partages'],
                              ['saves', 'Enregistrements'],
                              ['reach', 'Portée'],
                            ] as const
                          ).map(([f, label]) => (
                            <TextField
                              key={f}
                              label={`${label} (publication ${i + 1})`}
                              inputMode="decimal"
                              value={p[f]}
                              onChange={(e) => set({ [f]: e.target.value })}
                              error={issueFor(issues, `posts.${i}.${f}`)}
                            />
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <div>
                  <Button
                    variant="secondary"
                    icon={<Plus aria-hidden className="size-5" />}
                    onClick={() => update({ posts: { ...editedPosts(draft.posts), items: [...draft.posts.items, emptyPost(`pub-${++postSeq}`)] } })}
                  >
                    Ajouter une publication
                  </Button>
                </div>
              </>
            ) : null}
          </Step>

          {VISUAL_TYPES.has(draft.type) ? (
            <Step title="Visuels publiés">
              <AuditImages
                items={draft.images.items}
                brandColors={brandColors}
                platform={draft.platform}
                onChange={(items) => update({ images: { enabled: items.length > 0, items } })}
              />
            </Step>
          ) : null}

          {OBJECTIVE_TYPES.has(draft.type) ? (
            <Step title="Objectifs chiffrés">
              <p className="text-secondary text-fg-muted">
                Facultatif. Sans objectif, la fréquence et l’engagement sont mesurés mais pas rapportés à un objectif (N/D) : aucun repère de
                marché n’est inventé.
              </p>
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-5 accent-(--st-primary)"
                  checked={draft.objectives.none}
                  onChange={(e) => update({ objectives: { ...draft.objectives, none: e.target.checked } })}
                />
                <span className="text-fg">Aucun objectif chiffré n’est défini pour ce compte</span>
              </label>
              {!draft.objectives.none ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  {(
                    [
                      ['postsPerWeek', 'Publications par semaine visées', undefined],
                      ['engagementRateReach', 'Taux d’engagement visé sur la portée (%)', 'Interactions ÷ comptes touchés × 100.'],
                      ['engagementRateFollowers', 'Taux d’engagement visé sur les abonnés (%)', 'Interactions ÷ abonnés × 100.'],
                    ] as const
                  ).map(([f, label, help]) => (
                    <TextField
                      key={f}
                      label={label}
                      inputMode="decimal"
                      value={draft.objectives[f]}
                      onChange={(e) => update({ objectives: { ...draft.objectives, [f]: e.target.value } })}
                      error={issueFor(issues, `objectives.${f}`)}
                      help={help ?? 'Vide = non renseigné.'}
                    />
                  ))}
                </div>
              ) : null}
            </Step>
          ) : null}

          <Step title="Mots-clés métier">
            <TextArea
              label="Mots-clés"
              rows={2}
              value={draft.keywords}
              onChange={(e) => update({ keywords: e.target.value })}
              help="Séparés par des virgules, par exemple : pagne, couture, Ouagadougou."
            />
          </Step>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={wizard.back}>
              Retour
            </Button>
            <Button onClick={() => wizard.goTo(3)}>Vérifier</Button>
          </div>
        </>
      ) : null}

      {step === 3 ? (
        <Step title="Vérification">
          {imported ? (
            <Alert tone="success" title={`Données lues sur ${imported.platform} : « ${imported.name} »`}>
              Profil
              {imported.subscribersHidden || imported.subscribersOutdated ? '' : ', abonnés'} et{' '}
              {imported.postsInPeriod === 0
                ? `aucune ${imported.platform === 'YouTube' ? 'vidéo publiée' : 'publication'} sur la période`
                : `${imported.postsInPeriod} ${imported.platform === 'YouTube' ? 'vidéo' : 'publication'}${imported.postsInPeriod > 1 ? 's' : ''} de la période (${imported.complete ? 'liste complète' : 'les plus récentes seulement'})`}
              {imported.viewers ? ', avec les vues uniques mesurées par Meta (à la place de la portée)' : ''}
              . {imported.subscribersHidden ? `Le nombre d’abonnés est ${imported.platform === 'YouTube' ? 'masqué par la chaîne' : 'indisponible'} (N/D). ` : ''}
              {imported.subscribersOutdated ? 'La période est terminée : le nombre actuel d’abonnés n’est pas repris (N/D). ' : ''}
              {imported.postsInPeriod === 0 ? 'Élargissez la période pour analyser la régularité et l’engagement. ' : ''}
              Vérifiez puis lancez l’analyse. « Retour » ramène à la recherche, « Compléter la saisie » permet de corriger ou d’ajouter des données.
            </Alert>
          ) : null}
          <ul className="flex list-disc flex-col gap-1 pl-5 text-fg">
            <li>
              {AUDIT_TYPE_LABELS[draft.type]} · {draft.platform || 'réseau non précisé'} · du {draft.periodStart} au {draft.periodEnd}
            </li>
            <li>
              Profil : {draft.profile.enabled ? 'relevé' : 'non relevé'}
              {draft.profile.enabled && draft.profile.importLabel
                ? draft.profile.importLabel.includes('API officielle')
                  ? ' (lu par l’API officielle du réseau)'
                  : draft.profile.importLabel.includes('PDF scanné')
                  ? ' (bio tirée d’un PDF scanné, lu par reconnaissance de texte)'
                  : draft.profile.importLabel.includes('capture')
                    ? ' (bio tirée d’une capture, lue par reconnaissance de texte)'
                    : ' (bio tirée d’un PDF)'
                : ''}
            </li>
            <li>Statistiques du compte : {draft.account.enabled ? 'renseignées' : 'non renseignées'}</li>
            <li>
              Publications : {draft.posts.enabled ? `${draft.posts.items.length} (${draft.posts.complete ? 'liste complète' : 'échantillon'})` : 'aucune'}
              {undatedPosts(draft) > 0
                ? ` · ${undatedPosts(draft)} sans date, non analysée${undatedPosts(draft) > 1 ? 's' : ''} : ajoutez la date de publication`
                : ''}
            </li>
            {OBJECTIVE_TYPES.has(draft.type) ? (
              <li>
                Objectifs :{' '}
                {draft.objectives.none
                  ? 'aucun objectif chiffré défini'
                  : OBJECTIVE_FIELDS.filter((f) => draft.objectives[f].trim() !== '').length > 0
                    ? `${OBJECTIVE_FIELDS.filter((f) => draft.objectives[f].trim() !== '').length} renseigné(s)`
                    : 'non renseignés'}
              </li>
            ) : null}
            {VISUAL_TYPES.has(draft.type) ? (
              <li>
                Visuels : {draft.images.items.length > 0 ? `${draft.images.items.length} analysé${draft.images.items.length > 1 ? 's' : ''} sur cet appareil` : 'aucun'}
                {zonesLine(draft.images.items)}
                {kit && (kit.palette.length > 0 || kit.fonts.length > 0) ? ' · kit de marque pris en compte' : ''}
              </li>
            ) : null}
          </ul>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5 accent-(--st-primary)"
              checked={draft.attested}
              onChange={(e) => update({ attested: e.target.checked })}
            />
            <span className="text-fg">
              Ces données proviennent de sources que j’ai le droit d’utiliser (mon compte, un accès accordé par le client ou des informations
              publiques). Aucun mot de passe de réseau social n’a été utilisé.
            </span>
          </label>
          {issues.length > 0 ? (
            <Alert tone="danger" title="À corriger avant l’analyse">
              <ul className="list-disc pl-5">
                {issues.map((i) => (
                  <li key={`${i.field}-${i.message}`}>{i.message}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
          {engineError ? (
            <Alert tone="danger" title="Analyse impossible">
              {engineError}
            </Alert>
          ) : null}
          <div className="flex flex-wrap justify-between gap-3">
            <div className="flex flex-wrap gap-3">
              <Button variant="ghost" onClick={wizard.back}>
                Retour
              </Button>
              {imported ? (
                <Button variant="secondary" onClick={() => wizard.goTo(2)}>
                  Compléter la saisie
                </Button>
              ) : null}
            </div>
            <Button onClick={analyse}>Analyser</Button>
          </div>
        </Step>
      ) : null}
    </div>
  );
}

const periodFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'UTC' });

/** Description d'un audit en attente d'envoi (affichée dans la fiche de l'espace). */
export const auditLabel = (d: AuditDraft) =>
  `${AUDIT_TYPE_LABELS[d.type]} · ${d.platform || 'réseau non précisé'} · ${periodFmt.format(new Date(`${d.periodStart}T00:00:00Z`))} – ${periodFmt.format(
    new Date(`${d.periodEnd}T00:00:00Z`),
  )}`;

function Preview({
  w,
  draft,
  result,
  sources,
  onBack,
  onSaved,
}: {
  w: WorkspaceDetail;
  draft: AuditDraft;
  result: CoreAuditResult;
  sources: DraftSource[];
  onBack: () => void;
  onSaved: (auditId: string) => void;
}) {
  const save = useSaveAuditOrQueue(w.id);
  const sound = useSound();
  // Identifiant et date fixés une fois : un nouvel essai d'enregistrement ne crée pas de doublon.
  const [auditId] = useState(() => crypto.randomUUID());
  const [capturedAt] = useState(() => new Date().toISOString());
  const payload = useMemo(
    () => toSavePayload({ auditId, workspaceId: w.id, draft, sources, result, framework: FRAMEWORK, capturedAtIso: capturedAt }),
    [auditId, w.id, draft, sources, result, capturedAt],
  );
  const s = result.score;
  const recs = result.recommendations.recommendations;
  return (
    <div className="motion-audit-complete flex flex-col gap-6">
      <p className="text-secondary text-fg-muted">Étape 4 sur 4</p>
      <Step title="Résultat de l’analyse">
        <ScoreGauge score={s.globalScore} coverage={s.coverage} status={s.status} reliability={s.reliability} />
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {s.dimensions
            .filter((d) => !d.excluded)
            .map((d) => (
              <li key={d.id} className="flex justify-between gap-2 rounded-button border border-border px-3 py-2">
                <span className="text-fg">{DIMENSION_LABELS[d.id] ?? d.id}</span>
                <span className="font-medium text-fg">{d.score === null ? 'N/D' : `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(d.score)} / 100`}</span>
              </li>
            ))}
        </ul>
        <p className="text-secondary text-fg-muted">
          {s.evaluatedCount} critère(s) noté(s), {s.unavailableCount} non disponible(s) faute de données, {s.notApplicableCount} hors du périmètre de cet audit.
        </p>
      </Step>
      <Step title={`Recommandations (${recs.length})`}>
        {recs.length === 0 ? <p className="text-fg-muted">Aucune recommandation ne peut être justifiée par les données saisies.</p> : null}
        <ol className="flex flex-col gap-3">
          {recs.slice(0, 5).map((r) => (
            <li key={r.ruleId} className="flex flex-col gap-1 rounded-button border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={PRIORITY_TONES[r.priorityLevel]}>{PRIORITY_LABELS[r.priorityLevel]}</Badge>
                <span className="font-semibold text-fg">{r.title}</span>
              </div>
              <p className="text-fg">{r.action}</p>
              <p className="text-secondary text-fg-muted">Pourquoi : {describeReasons(r.reasons)}</p>
            </li>
          ))}
        </ol>
        {recs.length > 5 ? <p className="text-secondary text-fg-muted">Toutes les recommandations seront visibles après l’enregistrement.</p> : null}
      </Step>
      {save.isError ? (
        <Alert tone="danger" title="Enregistrement impossible">
          {dataErrorMessage(save.error)} Vous pouvez réessayer sans risque de doublon.
        </Alert>
      ) : null}
      {!canManage(w) && w.archived ? <Alert tone="warning" title="Espace archivé : l’audit ne peut pas être enregistré." /> : null}
      {save.data?.queued ? (
        <Alert tone="success" title="Audit enregistré sur cet appareil">
          Il sera envoyé automatiquement dès le retour de la connexion, sans doublon. Vous le retrouvez en attente dans la fiche de
          l’espace.{' '}
          <Link to={`/espaces/${w.id}`} className="font-medium text-primary-fg underline underline-offset-4">
            Retour à l’espace
          </Link>
        </Alert>
      ) : (
        <div className="flex justify-between">
          <Button variant="ghost" onClick={onBack} disabled={save.isPending}>
            Modifier les données
          </Button>
          <Button
            loading={save.isPending}
            disabled={w.archived}
            onClick={() =>
              save.mutate(
                { payload, label: auditLabel(draft) },
                {
                  onSuccess: ({ id, queued }) => {
                    sound('audit_complete');
                    if (!queued) onSaved(id);
                  },
                },
              )
            }
          >
            Enregistrer l’audit
          </Button>
        </div>
      )}
    </div>
  );
}

/** Nouvel audit en mode Core : paramètres, données, vérification, analyse sur l'appareil, enregistrement. */
/** Zones de texte mesurées (ADR-0043) pour la vérification : rien si aucune n'est indiquée. */
function zonesLine(images: readonly ImageDraft[]): string {
  const { measured, low } = regionsSummary(images);
  if (measured === 0) return '';
  return ` · ${measured} zone${measured > 1 ? 's' : ''} de texte mesurée${measured > 1 ? 's' : ''}, dont ${low} sous 4,5:1`;
}

export function NewAuditPage() {
  usePageTitle('Nouvel audit');
  const { id = '' } = useParams();
  const detail = useWorkspaceDetail(id);

  if (detail.isPending) return <LoadingState label="Chargement de l’espace…" />;
  if (detail.isLoadingError) {
    return <ErrorState titleAs="h1" title="Espace indisponible" description={dataErrorMessage(detail.error)} onRetry={() => void detail.refetch()} />;
  }
  const w = detail.data;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link to={`/espaces/${w.id}`} className="inline-flex items-center gap-1 text-secondary text-primary-fg underline underline-offset-4">
          <ArrowLeft aria-hidden className="size-4" /> {w.name}
        </Link>
        <h1 className="flex items-center gap-3 text-h1 font-bold text-fg">
          <IconTile icon={ClipboardPlus} tone="violet" size="lg" />
          Nouvel audit
        </h1>
        <p className="text-fg-muted">Analyse par le moteur Stratéo Core, sur cet appareil, à partir des données que vous fournissez.</p>
      </div>
      {w.archived ? (
        <Alert tone="warning" title="Espace archivé">
          Réactivez l’espace pour réaliser un audit.
        </Alert>
      ) : (
        <Editor w={w} />
      )}
    </div>
  );
}
