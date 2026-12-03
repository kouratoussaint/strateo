import type { OcrBlock, OcrEngine } from '../imports/ocr';
import type { AdminOverview, AdminRepository, AiModelSetting, AppVersions, FeatureFlag } from '../data/admin';
import type { AppNotification, NotificationRepository } from '../data/notifications';
import type { AppServices } from '../app/services';
import type { AuthErrorKind, AuthGateway, AuthOutcome, AuthUser, SignUpInput } from '../auth/types';
import { DataError, type AccountMode, type Profile, type ProfileRepository } from '../data/profiles';
import type { Sector, SetupWorkspaceInput, WorkspaceRepository, WorkspaceSummary } from '../data/workspaces';
import type {
  BusinessProfile,
  NewObjective,
  NewSocialAccount,
  Objective,
  ObjectiveStatus,
  SocialAccount,
  WorkspaceDetail,
  WorkspaceDetailRepository,
} from '../data/workspace-detail';
import { checkProfileUrl, type Platform } from '../data/social';
import { SocialSearchError, type SocialChannel, type SocialRead, type SocialSearchRepository, type FacebookLogin, type FacebookPage, type FacebookRead, type FacebookRepository } from '../data/social-search';
import { byPriority, type AdviceItem, type AuditDetail, type AuditListItem, type AuditRepository, type AuditSummary, type StoredRecommendation } from '../data/audits';
import type { SaveAuditPayload } from '../audit/payload';
import type { AccountRepository } from '../data/account';
import { MemoryOutboxStore } from '../offline/outbox';
import type { ImageFormat, Logo, LogoCodec } from '../brand/logo';
import type { RgbaImage } from '@strateo/visual-engine';
import { EMPTY_BRAND_KIT, validateBrandKit, type BrandKit, type BrandKitPatch, type BrandRepository } from '../data/brand';
import { OPEN_TASKS_MAX, sortTasks, type ActionPlan, type NewPlan, type OpenTask, type PlanRepository, type TaskStatus } from '../data/plans';

type Account = { id: string; email: string; password: string; confirmed: boolean; displayName: string };

/** Double en mémoire de l'authentification : comptes, codes à usage unique, erreurs programmables. */
export class FakeAuth implements AuthGateway {
  user: AuthUser | null = null;
  readonly accounts = new Map<string, Account>();
  /** Codes valides (reçus par e-mail) → identifiant du compte. */
  readonly codes = new Map<string, string>();
  readonly calls: { method: string; args: unknown[] }[] = [];
  /** Erreur à renvoyer au prochain appel de la méthode indiquée. */
  readonly failNext = new Map<keyof AuthGateway, AuthErrorKind>();
  private readonly listeners = new Set<(user: AuthUser | null) => void>();
  private seq = 0;

  addAccount(email: string, password: string, opts: { confirmed?: boolean; displayName?: string } = {}): Account {
    const account = { id: `u${++this.seq}`, email, password, confirmed: opts.confirmed ?? true, displayName: opts.displayName ?? '' };
    this.accounts.set(email, account);
    return account;
  }

  /** Ouvre une session sans passer par le formulaire. */
  signInAs(account: Account): void {
    this.setUser({ id: account.id, email: account.email });
  }

  private setUser(user: AuthUser | null) {
    this.user = user;
    for (const l of this.listeners) l(user);
  }

  private record(method: string, ...args: unknown[]) {
    this.calls.push({ method, args });
  }

  private failure(method: keyof AuthGateway): AuthOutcome | null {
    const error = this.failNext.get(method);
    if (error === undefined) return null;
    this.failNext.delete(method);
    return { ok: false, error };
  }

  callsOf(method: string) {
    return this.calls.filter((c) => c.method === method);
  }

  async currentUser() {
    return this.user;
  }

  subscribe(listener: (user: AuthUser | null) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async signIn(email: string, password: string): Promise<AuthOutcome> {
    this.record('signIn', email);
    const failed = this.failure('signIn');
    if (failed) return failed;
    const account = this.accounts.get(email.trim());
    if (!account || account.password !== password) return { ok: false, error: 'invalid_credentials' };
    if (!account.confirmed) return { ok: false, error: 'email_not_confirmed' };
    this.setUser({ id: account.id, email: account.email });
    return { ok: true };
  }

  async signUp(input: SignUpInput): Promise<AuthOutcome> {
    this.record('signUp', input);
    const failed = this.failure('signUp');
    if (failed) return failed;
    if (!this.accounts.has(input.email.trim())) {
      this.addAccount(input.email.trim(), input.password, { confirmed: false, displayName: input.displayName.trim() });
    }
    return { ok: true };
  }

  async resendConfirmation(email: string, redirectTo: string): Promise<AuthOutcome> {
    this.record('resendConfirmation', email, redirectTo);
    return this.failure('resendConfirmation') ?? { ok: true };
  }

  async requestPasswordReset(email: string, redirectTo: string): Promise<AuthOutcome> {
    this.record('requestPasswordReset', email, redirectTo);
    return this.failure('requestPasswordReset') ?? { ok: true };
  }

  async exchangeCode(code: string): Promise<AuthOutcome> {
    this.record('exchangeCode', code);
    const accountId = this.codes.get(code);
    if (accountId === undefined) return { ok: false, error: 'link_invalid' };
    this.codes.delete(code);
    const account = [...this.accounts.values()].find((a) => a.id === accountId);
    if (!account) return { ok: false, error: 'link_invalid' };
    account.confirmed = true;
    this.setUser({ id: account.id, email: account.email });
    return { ok: true };
  }

  async updatePassword(password: string): Promise<AuthOutcome> {
    this.record('updatePassword');
    const failed = this.failure('updatePassword');
    if (failed) return failed;
    const account = [...this.accounts.values()].find((a) => a.id === this.user?.id);
    if (!account) return { ok: false, error: 'reauthentication' };
    if (account.password === password) return { ok: false, error: 'same_password' };
    account.password = password;
    return { ok: true };
  }

  async signOut() {
    this.record('signOut');
    this.setUser(null);
  }
}

/** Double en mémoire des profils (même contrôle d'accès que la RLS : un utilisateur ne lit que le sien). */
export class FakeProfiles implements ProfileRepository {
  readonly rows = new Map<string, Profile>();
  failNext: DataError['kind'] | null = null;

  constructor(private readonly auth: FakeAuth) {}

  private guard(userId: string) {
    if (this.failNext) {
      const kind = this.failNext;
      this.failNext = null;
      throw new DataError(kind);
    }
    if (this.auth.user?.id !== userId) throw new DataError('forbidden');
  }

  private row(userId: string): Profile {
    const existing = this.rows.get(userId);
    if (existing) return existing;
    const account = [...this.auth.accounts.values()].find((a) => a.id === userId);
    const created: Profile = { id: userId, displayName: account?.displayName || null, accountMode: null };
    this.rows.set(userId, created);
    return created;
  }

  async get(userId: string) {
    this.guard(userId);
    return this.row(userId);
  }

  async updateDisplayName(userId: string, displayName: string) {
    this.guard(userId);
    const updated = { ...this.row(userId), displayName: displayName.trim() };
    this.rows.set(userId, updated);
    return updated;
  }

  async setAccountMode(userId: string, mode: AccountMode) {
    this.guard(userId);
    const updated = { ...this.row(userId), accountMode: mode };
    this.rows.set(userId, updated);
    return updated;
  }
}

export const FAKE_SECTORS: Sector[] = [
  { id: 'general', label: 'Autre / Général' },
  { id: 'restaurant', label: 'Restauration' },
  { id: 'mode', label: 'Mode et habillement' },
];

/** Double des espaces : chaque espace appartient à un utilisateur, qui seul le voit (comme la RLS). */
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type FakeSpace = Mutable<WorkspaceSummary> & {
  ownerId: string;
  timezone: string;
  details: Pick<BusinessProfile, 'description' | 'audience' | 'contactEmail' | 'contactPhone' | 'website'>;
  objectives: Objective[];
  socials: SocialAccount[];
};

const emptyDetails = (): FakeSpace['details'] => ({ description: null, audience: null, contactEmail: null, contactPhone: null, website: null });

export class FakeWorkspaces implements WorkspaceRepository {
  readonly rows: FakeSpace[] = [];
  readonly setupCalls: SetupWorkspaceInput[] = [];
  failNext: DataError['kind'] | null = null;

  constructor(private readonly auth: FakeAuth) {}

  private take() {
    const value = this.failNext;
    if (value) {
      this.failNext = null;
      throw new DataError(value);
    }
  }

  async listMine() {
    this.take();
    const me = this.auth.user?.id;
    return this.rows
      .filter((w) => w.ownerId === me)
      .map((w): WorkspaceSummary => ({
        id: w.id,
        name: w.name,
        type: w.type,
        archived: w.archived,
        sectorId: w.sectorId,
        country: w.country,
        city: w.city,
      }));
  }

  async setup(input: SetupWorkspaceInput) {
    this.setupCalls.push(input);
    this.take();
    const me = this.auth.user?.id;
    if (!me) throw new DataError('forbidden');
    const existing = this.rows.find((w) => w.id === input.id);
    if (existing) {
      if (existing.ownerId !== me) throw new DataError('forbidden');
      return existing.id;
    }
    this.rows.push({
      id: input.id,
      ownerId: me,
      name: input.name.trim(),
      type: input.type,
      archived: false,
      sectorId: input.sectorId,
      country: input.country,
      city: input.city,
      timezone: input.timezone,
      details: emptyDetails(),
      objectives: [],
      socials: [],
    });
    return input.id;
  }

  async sectors() {
    return FAKE_SECTORS;
  }
}

/** Double de la fiche d'espace : mêmes règles que la RLS (membre pour lire, gestion sur espace actif). */
export class FakeWorkspaceDetail implements WorkspaceDetailRepository {
  failNext: DataError['kind'] | null = null;
  private seq = 0;

  constructor(
    private readonly auth: FakeAuth,
    private readonly store: FakeWorkspaces,
  ) {}

  private visible(id: string): FakeSpace {
    const w = this.store.rows.find((r) => r.id === id && r.ownerId === this.auth.user?.id);
    if (!w) throw new DataError('not_found');
    return w;
  }

  private manageable(id: string): FakeSpace {
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
    const w = this.visible(id);
    if (w.archived) throw new DataError('forbidden');
    return w;
  }

  async get(workspaceId: string): Promise<WorkspaceDetail> {
    const w = this.visible(workspaceId);
    return {
      id: w.id,
      name: w.name,
      type: w.type,
      archived: w.archived,
      role: 'owner',
      profile: {
        sectorId: w.sectorId ?? 'general',
        country: w.country ?? 'BF',
        city: w.city,
        timezone: w.timezone,
        ...w.details,
      },
      objectives: [...w.objectives],
      socialAccounts: [...w.socials],
    };
  }

  async rename(workspaceId: string, name: string) {
    this.manageable(workspaceId).name = name.trim();
  }

  async updateProfile(workspaceId: string, p: BusinessProfile) {
    const w = this.manageable(workspaceId);
    Object.assign(w, { sectorId: p.sectorId, country: p.country, city: p.city, timezone: p.timezone });
    w.details = {
      description: p.description,
      audience: p.audience,
      contactEmail: p.contactEmail,
      contactPhone: p.contactPhone,
      website: p.website,
    };
  }

  async addObjective(workspaceId: string, o: NewObjective) {
    this.manageable(workspaceId).objectives.push({ id: `o${++this.seq}`, ...o, objective: o.objective.trim(), status: 'active' });
  }

  async setObjectiveStatus(workspaceId: string, objectiveId: string, status: ObjectiveStatus) {
    const w = this.manageable(workspaceId);
    w.objectives = w.objectives.map((o) => (o.id === objectiveId ? { ...o, status } : o));
  }

  async deleteObjective(workspaceId: string, objectiveId: string) {
    const w = this.manageable(workspaceId);
    w.objectives = w.objectives.filter((o) => o.id !== objectiveId);
  }

  async addSocialAccount(workspaceId: string, a: NewSocialAccount) {
    const w = this.manageable(workspaceId);
    const url = checkProfileUrl(a.platform, a.profileUrl);
    if (!url.ok) throw new DataError('invalid');
    if (w.socials.some((s) => s.platform === a.platform && s.profileUrl === url.url)) throw new DataError('duplicate');
    w.socials.push({ id: `s${++this.seq}`, platform: a.platform, profileUrl: url.url, handle: a.handle?.trim() || null });
  }

  async deleteSocialAccount(workspaceId: string, accountId: string) {
    const w = this.manageable(workspaceId);
    w.socials = w.socials.filter((s) => s.id !== accountId);
  }

  async convertProspect(workspaceId: string) {
    const w = this.visible(workspaceId);
    if (w.type !== 'prospect') throw new DataError('invalid');
    w.type = 'client';
  }

  async setArchived(workspaceId: string, archived: boolean) {
    this.visible(workspaceId).archived = archived;
  }
}

type P = Record<string, unknown>;
const arr = (v: unknown): P[] => (Array.isArray(v) ? (v as P[]) : []);

/**
 * Double des audits : conserve la charge utile envoyée à save_core_audit et la relit comme le ferait la base
 * (espace visible uniquement par son propriétaire, enregistrement idempotent).
 */
export class FakeAudits implements AuditRepository {
  readonly saved = new Map<string, P>();
  /** Recommandations passées à « acceptée » (par la création d'un plan). */
  readonly accepted = new Set<string>();
  readonly removeCalls: string[] = [];
  failRemoveNext: DataError['kind'] | null = null;
  /** Appelé après une suppression (les plans de l'audit disparaissent avec lui, comme delete_audit). */
  onRemove: (auditId: string) => void = () => undefined;
  readonly saveCalls: P[] = [];
  failNext: DataError['kind'] | null = null;
  /** Nombre de lectures en échec (réseau) des pages Audits et Conseils. */
  failListAll = 0;
  failAdvice = 0;
  readonly adviceCalls: (readonly string[])[] = [];

  constructor(
    private readonly auth: FakeAuth,
    private readonly store: FakeWorkspaces,
  ) {}

  private mine(workspaceId: string) {
    return this.store.rows.some((w) => w.id === workspaceId && w.ownerId === this.auth.user?.id && !w.archived);
  }

  /** Audit terminé déposé directement (sans passer par le moteur) pour les tests de suivi. */
  seed(id: string, workspaceId: string, recommendations: readonly P[], extra: P = {}) {
    this.saved.set(id, {
      id,
      workspace_id: workspaceId,
      type: 'profile',
      platform: 'instagram',
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      final_status: 'completed',
      completed_at: '2026-12-02T10:00:00Z',
      framework_version: '1.0.0-draft',
      score: { status: 'insufficient', global_score: null, coverage: 20, weights_source: 'default', engine_version: 'test' },
      sources: [],
      evidence: [],
      criteria: [],
      dimensions: [],
      recommendations,
      ...extra,
    });
  }

  async save(payload: SaveAuditPayload) {
    this.saveCalls.push(payload);
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
    const id = payload.id as string;
    if (!this.mine(payload.workspace_id as string)) throw new DataError('forbidden');
    if (!this.saved.has(id)) this.saved.set(id, { ...payload, completed_at: '2026-12-02T10:00:00Z' });
    return id;
  }

  private summary(p: P): AuditSummary {
    const score = p.score as P;
    return {
      id: p.id as string,
      workspaceId: p.workspace_id as string,
      type: p.type as string,
      platform: (p.platform as string | null) ?? null,
      periodStart: p.period_start as string,
      periodEnd: p.period_end as string,
      status: p.final_status as AuditSummary['status'],
      completedAt: p.completed_at as string,
      scoreStatus: score.status as string,
      globalScore: (score.global_score as number | null) ?? null,
      coverage: (score.coverage as number | null) ?? null,
    };
  }

  async remove(auditId: string) {
    this.removeCalls.push(auditId);
    const kind = this.failRemoveNext;
    if (kind) {
      this.failRemoveNext = null;
      throw new DataError(kind);
    }
    const p = this.saved.get(auditId);
    if (!p || !this.store.rows.some((w) => w.id === p.workspace_id && w.ownerId === this.auth.user?.id)) return false;
    if (!this.mine(p.workspace_id as string)) throw new DataError('forbidden');
    this.saved.delete(auditId);
    this.onRemove(auditId);
    return true;
  }

  async listForWorkspace(workspaceId: string) {
    return [...this.saved.values()].filter((p) => p.workspace_id === workspaceId && this.store.rows.some((w) => w.id === workspaceId && w.ownerId === this.auth.user?.id)).map((p) => this.summary(p)).reverse();
  }

  async listAll(): Promise<AuditListItem[]> {
    if (this.failListAll > 0) {
      this.failListAll -= 1;
      throw new DataError('network');
    }
    return [...this.saved.values()]
      .flatMap((p) => {
        const w = this.store.rows.find((r) => r.id === p.workspace_id && r.ownerId === this.auth.user?.id);
        return w ? [{ ...this.summary(p), workspaceName: w.name, workspaceArchived: w.archived }] : [];
      })
      .reverse();
  }

  async listRecommendations(auditIds: readonly string[]): Promise<AdviceItem[]> {
    this.adviceCalls.push(auditIds);
    if (this.failAdvice > 0) {
      this.failAdvice -= 1;
      throw new DataError('network');
    }
    const out: AdviceItem[] = [];
    for (const id of auditIds) {
      const detail = await this.get(id).catch(() => null);
      if (detail) out.push(...detail.recommendations.map((r) => ({ ...r, auditId: id, workspaceId: detail.workspaceId })));
    }
    return out.sort(byPriority);
  }

  async get(auditId: string): Promise<AuditDetail> {
    const p = this.saved.get(auditId);
    if (!p || !this.store.rows.some((w) => w.id === p.workspace_id && w.ownerId === this.auth.user?.id)) throw new DataError('not_found');
    const score = p.score as P;
    const sources = new Map(arr(p.sources).map((s) => [s.id as string, s]));
    return {
      ...this.summary(p),
      frameworkVersion: p.framework_version as string,
      scoreLevel: (score.score_level as string | null) ?? null,
      coverageLevel: (score.coverage_level as string | null) ?? null,
      reliability: (score.reliability as number | null) ?? null,
      weightsSource: score.weights_source as string,
      engineVersion: score.engine_version as string,
      dimensions: arr(p.dimensions).map((d) => ({
        dimensionId: d.dimension_id as string,
        weight: d.weight as number,
        excluded: d.excluded as boolean,
        score: (d.score as number | null) ?? null,
        coverage: (d.coverage as number | null) ?? null,
        evaluatedCount: d.evaluated_count as number,
        unavailableCount: d.unavailable_count as number,
        notApplicableCount: d.not_applicable_count as number,
      })),
      criteria: arr(p.criteria).map((c) => ({
        criterionId: c.criterion_id as string,
        status: c.status as 'evaluated',
        score: (c.score as number | null) ?? null,
        method: c.method as string,
        justification: (c.justification as string | null) ?? null,
        evidenceIds: c.evidence_ids as string[],
      })),
      recommendations: arr(p.recommendations).map((r, i) => ({
        id: `${auditId}-r${i}`,
        criterionId: r.criterion_id as string,
        ruleId: r.rule_id as string,
        observation: r.observation as string,
        action: r.action as string,
        priority: r.priority as number,
        priorityLevel: r.priority_level as StoredRecommendation['priorityLevel'],
        costFcfa: (r.cost_fcfa as number | null) ?? null,
        effort: r.effort as StoredRecommendation['effort'],
        kpi: (r.kpi as string | null) ?? null,
        basis: (r.basis as string | null) ?? null,
        status: this.accepted.has(`${auditId}-r${i}`) ? ('accepted' as const) : ('open' as const),
      })),
      evidence: arr(p.evidence).map((e) => ({
        id: e.id as string,
        source: e.evidence_source as string,
        provenance: (sources.get(e.source_id as string)?.provenance as string) ?? '',
        excerpt: (e.excerpt as string | null) ?? null,
        confidence: (e.confidence as number | null | undefined) ?? null,
      })),
    };
  }
}

/** Plans d'action en mémoire, avec les mêmes règles que create_action_plan (idempotence, droits, acceptation). */
export class FakePlans implements PlanRepository {
  readonly plans = new Map<string, ActionPlan>();
  readonly createCalls: NewPlan[] = [];
  failNext: DataError['kind'] | null = null;
  failStatusNext: DataError['kind'] | null = null;

  constructor(
    private readonly auth: FakeAuth,
    private readonly store: FakeWorkspaces,
    private readonly audits: FakeAudits,
  ) {}

  private mine(workspaceId: string) {
    return this.store.rows.some((w) => w.id === workspaceId && w.ownerId === this.auth.user?.id && !w.archived);
  }

  async create(plan: NewPlan) {
    this.createCalls.push(plan);
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
    if (!this.mine(plan.workspaceId)) throw new DataError('forbidden');
    if (plan.tasks.length === 0) throw new DataError('invalid');
    if (!this.plans.has(plan.id)) {
      this.plans.set(plan.id, {
        id: plan.id,
        workspaceId: plan.workspaceId,
        auditId: plan.auditId,
        title: plan.title,
        horizonDays: plan.horizonDays,
        tasks: plan.tasks.map((t) => ({ ...t, status: 'todo' as const, completedAt: null, version: 1 })),
      });
      for (const t of plan.tasks) if (t.recommendationId) this.audits.accepted.add(t.recommendationId);
    }
    return plan.id;
  }

  /** Nombre de lectures en échec (réseau) des tâches de l'accueil. */
  failOpenTasks = 0;

  async openTasks(): Promise<OpenTask[]> {
    if (this.failOpenTasks > 0) {
      this.failOpenTasks -= 1;
      throw new DataError('network');
    }
    const out: OpenTask[] = [];
    for (const plan of this.plans.values()) {
      const w = this.store.rows.find((r) => r.id === plan.workspaceId && r.ownerId === this.auth.user?.id);
      if (!w || w.archived) continue;
      for (const t of plan.tasks) {
        if (t.status !== 'todo' && t.status !== 'in_progress') continue;
        out.push({ id: t.id, title: t.title, status: t.status, priorityLevel: t.priorityLevel, dueAt: t.dueAt, workspaceId: w.id, workspaceName: w.name, auditId: plan.auditId });
      }
    }
    return out.sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999')).slice(0, OPEN_TASKS_MAX);
  }

  async forAudit(auditId: string) {
    const plan = [...this.plans.values()].reverse().find((p) => p.auditId === auditId);
    if (!plan || !this.store.rows.some((w) => w.id === plan.workspaceId && w.ownerId === this.auth.user?.id)) return null;
    return { ...plan, tasks: sortTasks(plan.tasks) };
  }

  readonly statusCalls: { taskId: string; status: TaskStatus; expectedVersion: number }[] = [];

  async setTaskStatus(workspaceId: string, taskId: string, status: TaskStatus, expectedVersion: number) {
    this.statusCalls.push({ taskId, status, expectedVersion });
    const kind = this.failStatusNext;
    if (kind) {
      this.failStatusNext = null;
      throw new DataError(kind);
    }
    if (!this.mine(workspaceId)) throw new DataError('forbidden');
    for (const [id, plan] of this.plans) {
      const task = plan.tasks.find((t) => t.id === taskId);
      if (plan.workspaceId !== workspaceId || !task) continue;
      // Comme la mise à jour conditionnée par la version : aucune ligne si la tâche a changé entre-temps.
      if (task.version !== expectedVersion) throw new DataError('conflict');
      this.plans.set(id, {
        ...plan,
        tasks: plan.tasks.map((t) =>
          t.id === taskId ? { ...t, status, completedAt: status === 'done' ? '2026-12-02T11:00:00Z' : null, version: t.version + 1 } : t,
        ),
      });
      return task.version + 1;
    }
    throw new DataError('conflict');
  }

  /** Modification faite ailleurs (autre membre, autre appareil) : nouvelle version de la tâche. */
  changeElsewhere(taskId: string, status: TaskStatus) {
    for (const [id, plan] of this.plans) {
      if (!plan.tasks.some((t) => t.id === taskId)) continue;
      this.plans.set(id, { ...plan, tasks: plan.tasks.map((t) => (t.id === taskId ? { ...t, status, version: t.version + 1 } : t)) });
    }
  }
}

/** Suppressions (compte, espace) avec les mêmes règles que delete_my_account et delete_workspace. */
export class FakeAccount implements AccountRepository {
  readonly deleteCalls: string[] = [];
  failNext: DataError['kind'] | null = null;

  constructor(
    private readonly auth: FakeAuth,
    private readonly profiles: FakeProfiles,
    private readonly store: FakeWorkspaces,
    private readonly audits: FakeAudits,
  ) {}

  private fail() {
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
  }

  async deleteAccount(confirmation: string) {
    this.deleteCalls.push(`account:${confirmation}`);
    this.fail();
    const user = this.auth.user;
    if (!user) throw new DataError('forbidden');
    if (confirmation !== 'SUPPRIMER') throw new DataError('invalid');
    for (const w of this.store.rows.filter((r) => r.ownerId === user.id)) this.dropWorkspace(w.id);
    for (const [email, a] of this.auth.accounts) if (a.id === user.id) this.auth.accounts.delete(email);
    this.profiles.rows.delete(user.id);
  }

  async deleteWorkspace(workspaceId: string, confirmName: string) {
    this.deleteCalls.push(`workspace:${workspaceId}`);
    this.fail();
    const w = this.store.rows.find((r) => r.id === workspaceId);
    if (!w || w.ownerId !== this.auth.user?.id) throw new DataError('forbidden');
    if (confirmName !== w.name) throw new DataError('invalid');
    this.dropWorkspace(workspaceId);
  }

  private dropWorkspace(id: string) {
    const i = this.store.rows.findIndex((r) => r.id === id);
    if (i >= 0) this.store.rows.splice(i, 1);
    for (const [auditId, p] of this.audits.saved) if (p.workspace_id === id) this.audits.saved.delete(auditId);
  }
}

/** Kit de marque et logos en mémoire, avec les règles de la base (gestionnaires de l'espace, titulaire du logo). */
/** Administration en mémoire : désignation, réglages et vue d'ensemble (les règles serveur sont testées en pgTAP). */
export class FakeAdmin implements AdminRepository {
  readonly admins = new Set<string>();
  readonly calls: string[] = [];
  failNext: DataError['kind'] | null = null;
  flags: FeatureFlag[] = [
    { key: 'ai.generative', enabled: false, description: 'IA générative (passerelle serveur, consentement requis) — ADR-0006', updatedAt: '2026-12-01T18:05:00Z' },
    { key: 'client.portal', enabled: false, description: 'Portail client invité (V2)', updatedAt: '2026-12-01T18:05:00Z' },
  ];
  models: AiModelSetting[] = [
    { id: 'gemini-flash', provider: 'gemini', model: 'gemini-flash', enabled: false, dailyLimit: 0, reusesCustomerData: true, notes: null },
  ];
  versions: AppVersions = {};

  constructor(private readonly auth: FakeAuth) {}

  private check() {
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
    if (!this.auth.user || !this.admins.has(this.auth.user.id)) throw new DataError('forbidden');
  }

  async isAdmin() {
    return !!this.auth.user && this.admins.has(this.auth.user.id);
  }

  async overview(): Promise<AdminOverview> {
    this.check();
    return {
      generatedAt: '2026-12-02T08:00:00Z',
      users: { total: 12, new30d: 3 },
      workspaces: { active: 9, archived: 1, byType: { business: 4, client: 5 } },
      audits: { total: 20, last30d: 7, unfinished: 1 },
      plans: { active: 5, tasksOpen: 14, tasksDone: 6 },
      ai: { models: this.models, usageToday: [], outcomes30d: {} },
      errors: { ai30d: 0, deletionsFailed: 1, deletionsPending: 0, security30d: { 'admin.feature_flag': 2 } },
      versions: { settings: this.versions, engines30d: [{ engineVersion: '1.0.0', frameworkVersion: '1.0.0-draft', audits: 7 }] },
      flags: this.flags,
    };
  }

  async setFeatureFlag(key: string, enabled: boolean) {
    this.check();
    this.calls.push(`flag:${key}:${enabled}`);
    this.flags = this.flags.map((f) => (f.key === key ? { ...f, enabled } : f));
  }

  async setAiModel(id: string, enabled: boolean, dailyLimit: number) {
    this.check();
    if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 100_000) throw new DataError('invalid');
    this.calls.push(`model:${id}:${enabled}:${dailyLimit}`);
    this.models = this.models.map((m) => (m.id === id ? { ...m, enabled, dailyLimit } : m));
  }

  async setVersions(versions: AppVersions) {
    this.check();
    this.calls.push(`versions:${JSON.stringify(versions)}`);
    this.versions = Object.fromEntries(Object.entries(versions).filter(([, v]) => v !== undefined));
  }
}

/** Notifications en mémoire de la personne connectée ; les rappels eux-mêmes sont testés en pgTAP (ADR-0037). */
export class FakeNotifications implements NotificationRepository {
  readonly rows: ({ -readonly [K in keyof AppNotification]: AppNotification[K] } & { userId: string; dismissedAt: string | null })[] = [];
  readonly synced: string[][] = [];
  refreshCalls = 0;
  failNext: DataError['kind'] | null = null;
  /** Nombre de lectures de la liste à faire échouer (réseau), indépendamment des autres appels. */
  failList = 0;
  private seq = 0;

  constructor(private readonly auth: FakeAuth) {}

  private fail() {
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
  }

  private mine() {
    const id = this.auth.user?.id;
    return this.rows.filter((n) => n.userId === id && n.dismissedAt === null);
  }

  add(userId: string, n: Partial<AppNotification> & Pick<AppNotification, 'type' | 'title'>) {
    const row = { id: `notif-${++this.seq}`, body: null, workspaceId: null, readAt: null, createdAt: new Date(Date.UTC(2026, 11, 2, 8, this.seq)).toISOString(), ...n, userId, dismissedAt: null };
    this.rows.push(row);
    return row;
  }

  async refresh() {
    this.fail();
    this.refreshCalls += 1;
    return this.mine().filter((n) => n.readAt === null).length;
  }

  async list() {
    this.fail();
    if (this.failList > 0) {
      this.failList -= 1;
      throw new DataError('network');
    }
    return this.mine()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((n): AppNotification => ({ id: n.id, type: n.type, title: n.title, body: n.body, workspaceId: n.workspaceId, readAt: n.readAt, createdAt: n.createdAt }));
  }

  async markRead(ids: readonly string[]) {
    this.fail();
    for (const n of this.mine()) if (ids.includes(n.id) && n.readAt === null) n.readAt = '2026-12-02T09:00:00.000Z';
  }

  async dismiss(id: string) {
    this.fail();
    const n = this.mine().find((x) => x.id === id);
    if (n) n.dismissedAt = '2026-12-02T09:00:00.000Z';
  }

  async recordSyncedAudits(auditIds: readonly string[]) {
    this.fail();
    this.synced.push([...auditIds]);
  }
}

export class FakeBrand implements BrandRepository {
  readonly kits = new Map<string, BrandKit>();
  readonly logos = new Map<string, Logo>();
  failNext: DataError['kind'] | null = null;

  constructor(
    private readonly auth: FakeAuth,
    private readonly store: FakeWorkspaces,
  ) {}

  private fail() {
    const kind = this.failNext;
    if (kind) {
      this.failNext = null;
      throw new DataError(kind);
    }
  }

  private manageable(workspaceId: string) {
    return this.store.rows.some((w) => w.id === workspaceId && w.ownerId === this.auth.user?.id && !w.archived);
  }

  async kit(workspaceId: string) {
    this.fail();
    if (!this.store.rows.some((w) => w.id === workspaceId && w.ownerId === this.auth.user?.id)) return null;
    return this.kits.get(workspaceId) ?? null;
  }

  async saveKit(workspaceId: string, patch: BrandKitPatch) {
    this.fail();
    const invalid = validateBrandKit(patch);
    if (invalid) throw invalid;
    if (!this.manageable(workspaceId)) throw new DataError('forbidden');
    this.kits.set(workspaceId, { ...(this.kits.get(workspaceId) ?? EMPTY_BRAND_KIT), ...patch });
  }

  async setKitLogo(workspaceId: string, logo: Logo | null) {
    this.fail();
    if (!this.manageable(workspaceId)) throw new DataError('forbidden');
    this.kits.set(workspaceId, { ...(this.kits.get(workspaceId) ?? EMPTY_BRAND_KIT), logo });
  }

  async myLogo(userId: string) {
    this.fail();
    return userId === this.auth.user?.id ? (this.logos.get(userId) ?? null) : null;
  }

  async setMyLogo(userId: string, logo: Logo | null) {
    this.fail();
    if (userId !== this.auth.user?.id) throw new DataError('forbidden');
    if (logo) this.logos.set(userId, logo);
    else this.logos.delete(userId);
  }
}

/** Réduction simulée : le PNG « réduit » est fourni par le test (jsdom ne dessine pas). */
/** En-tête JPEG minimal (APP0 puis SOF0, 37 × 23 px) : de quoi lire les dimensions sans image complète. */
export const TINY_JPEG_HEADER = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array<number>(14).fill(0), 0xff, 0xc0, 0, 17, 8, 0, 23, 0, 37, 3);

export class FakeLogoCodec implements LogoCodec {
  readonly calls: { format: ImageFormat; max: number }[] = [];
  /** PNG renvoyé (1 × 1 transparent par défaut) ; une erreur simule une image illisible. */
  output: Uint8Array | Error = TINY_PNG;

  async toPng(_bytes: Uint8Array, format: ImageFormat, max: number) {
    this.calls.push({ format, max });
    if (this.output instanceof Error) throw this.output;
    return this.output;
  }
}

/** Lecture de texte simulée (OCR, ADR-0044) : paragraphes fournis par le test. */
export class FakeOcr implements OcrEngine {
  /** Paragraphes renvoyés (ou fonction de la page) ; une erreur simule un échec (module indisponible, image illisible). */
  next: readonly OcrBlock[] | Error | ((page: number) => readonly OcrBlock[] | Error) = [];
  readonly calls: { name: string; page: number }[] = [];
  /** Type des images reçues (JPEG ou PNG pour les pages d'un PDF scanné). */
  readonly types: string[] = [];

  async recognize(image: Blob, page: number): Promise<OcrBlock[]> {
    this.calls.push({ name: image instanceof File ? image.name : 'blob', page });
    this.types.push(image.type);
    const result = typeof this.next === 'function' ? this.next(page) : this.next;
    if (result instanceof Error) throw result;
    return [...result];
  }
}

/** Décodage simulé : image fournie par le test (jsdom ne lit pas les pixels). */
export class FakeImageDecoder {
  /** 1080 × 1080, moitié bleu nuit, moitié blanc ; une erreur simule un fichier illisible. */
  next: RgbaImage | Error = halfImage(1080, 1080, [4, 27, 61], [255, 255, 255]);

  async decode(): Promise<RgbaImage> {
    if (this.next instanceof Error) throw this.next;
    return this.next;
  }
}

export function halfImage(width: number, height: number, top: readonly number[], bottom: readonly number[]): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const [r, g, b] = y < height / 2 ? top : bottom;
    for (let x = 0; x < width; x++) data.set([r ?? 0, g ?? 0, b ?? 0, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}

/** PNG 1 × 1 valide. */
export const TINY_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

/** Recherche de profils simulée (ADR-0048) : résultats, lecture et erreurs fournis par le test, appels enregistrés. */
export class FakeSocialSearch implements SocialSearchRepository {
  results: SocialChannel[] | Error = [];
  reads = new Map<string, SocialRead>();
  readError: Error | null = null;
  readonly calls: string[] = [];

  async search(platform: Platform, query: string): Promise<SocialChannel[]> {
    this.calls.push(`search ${platform} ${query}`);
    if (this.results instanceof Error) throw this.results;
    return [...this.results];
  }

  async read(platform: Platform, id: string, since: string, until: string): Promise<SocialRead> {
    this.calls.push(`read ${platform} ${id} ${since} ${until}`);
    if (this.readError) throw this.readError;
    const read = this.reads.get(id);
    if (!read) throw new SocialSearchError('not_found');
    return read;
  }
  readonly facebook = new FakeFacebook(this.calls);
}

/** Facebook simulé (ADR-0056) : connexion terminée après `pendingPolls` interrogations, Pages et lectures fournies. */
export class FakeFacebook implements FacebookRepository {
  constructor(private readonly calls: string[]) {}
  /** Interrogations « pages » renvoyant « pending » avant la fin de la connexion. */
  pendingPolls = 0;
  managed: FacebookPage[] = [];
  found: FacebookPage[] | Error = [];
  reads = new Map<string, FacebookRead>();
  readError: Error | null = null;
  connectError: Error | null = null;
  lastOrigin: string | null | undefined;

  async connect(origin: string | null): Promise<FacebookLogin> {
    this.calls.push(`facebook connect ${origin ?? 'android'}`);
    this.lastOrigin = origin;
    if (this.connectError) throw this.connectError;
    return { url: 'https://www.facebook.com/v27.0/dialog/oauth?client_id=1', connection: 'c'.repeat(32) };
  }

  async pages(connection: string): Promise<FacebookPage[]> {
    this.calls.push(`facebook pages ${connection.slice(0, 4)}`);
    if (this.pendingPolls > 0) {
      this.pendingPolls -= 1;
      throw new SocialSearchError('pending');
    }
    return [...this.managed];
  }

  async disconnect(connection: string): Promise<void> {
    this.calls.push(`facebook disconnect ${connection.slice(0, 4)}`);
  }

  async search(query: string): Promise<FacebookPage[]> {
    this.calls.push(`facebook search ${query}`);
    if (this.found instanceof Error) throw this.found;
    return [...this.found];
  }

  async read(id: string, since: string, until: string, connection: string | null): Promise<FacebookRead> {
    this.calls.push(`facebook read ${id} ${since} ${until} ${connection ? 'connectée' : 'publique'}`);
    if (this.readError) throw this.readError;
    const read = this.reads.get(id);
    if (!read) throw new SocialSearchError('not_found');
    return read;
  }
}

export function fakeServices(): {
  services: AppServices;
  auth: FakeAuth;
  profiles: FakeProfiles;
  workspaces: FakeWorkspaces;
  workspaceDetail: FakeWorkspaceDetail;
  audits: FakeAudits;
  plans: FakePlans;
  account: FakeAccount;
  outbox: MemoryOutboxStore;
  brand: FakeBrand;
  logoCodec: FakeLogoCodec;
  imageDecoder: FakeImageDecoder;
  notifications: FakeNotifications;
  admin: FakeAdmin;
  ocr: FakeOcr;
  socialSearch: FakeSocialSearch;
} {
  const auth = new FakeAuth();
  const profiles = new FakeProfiles(auth);
  const workspaces = new FakeWorkspaces(auth);
  const workspaceDetail = new FakeWorkspaceDetail(auth, workspaces);
  const audits = new FakeAudits(auth, workspaces);
  const plans = new FakePlans(auth, workspaces, audits);
  audits.onRemove = (auditId) => {
    for (const [id, plan] of plans.plans) if (plan.auditId === auditId) plans.plans.delete(id);
  };
  const account = new FakeAccount(auth, profiles, workspaces, audits);
  const outbox = new MemoryOutboxStore();
  const brand = new FakeBrand(auth, workspaces);
  const logoCodec = new FakeLogoCodec();
  const imageDecoder = new FakeImageDecoder();
  const notifications = new FakeNotifications(auth);
  const admin = new FakeAdmin(auth);
  const ocr = new FakeOcr();
  const socialSearch = new FakeSocialSearch();
  // Versions publiées : celles enregistrées par l'administration en mémoire.
  const settings = { publishedVersions: async () => admin.versions };
  return {
    services: {
      auth,
      profiles,
      workspaces,
      workspaceDetail,
      audits,
      plans,
      account,
      outbox,
      brand,
      logoCodec,
      imageDecoder: () => imageDecoder.decode(),
      ocr,
      notifications,
      admin,
      settings,
      socialSearch,
    },
    socialSearch,
    imageDecoder,
    ocr,
    notifications,
    admin,
    outbox,
    brand,
    logoCodec,
    auth,
    profiles,
    workspaces,
    workspaceDetail,
    audits,
    plans,
    account,
  };
}

/** Compte dont l'accueil est terminé : mode choisi et premier espace créé. */
export function onboard(
  ctx: { profiles: FakeProfiles; workspaces: FakeWorkspaces },
  account: { id: string; displayName: string },
  mode: AccountMode = 'business',
  workspace: Partial<FakeSpace> = {},
) {
  ctx.profiles.rows.set(account.id, { id: account.id, displayName: account.displayName || null, accountMode: mode });
  ctx.workspaces.rows.push({
    id: `ws-${account.id}`,
    ownerId: account.id,
    name: 'Boutique Awa',
    type: mode === 'smm' || mode === 'agency' ? 'client' : mode === 'creator' ? 'creator' : 'business',
    archived: false,
    sectorId: 'mode',
    country: 'BF',
    city: 'Ouagadougou',
    timezone: 'Africa/Ouagadougou',
    details: emptyDetails(),
    objectives: [],
    socials: [],
    ...workspace,
  });
}
