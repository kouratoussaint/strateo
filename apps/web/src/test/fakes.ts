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
import { checkProfileUrl } from '../data/social';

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

export function fakeServices(): {
  services: AppServices;
  auth: FakeAuth;
  profiles: FakeProfiles;
  workspaces: FakeWorkspaces;
  workspaceDetail: FakeWorkspaceDetail;
} {
  const auth = new FakeAuth();
  const profiles = new FakeProfiles(auth);
  const workspaces = new FakeWorkspaces(auth);
  const workspaceDetail = new FakeWorkspaceDetail(auth, workspaces);
  return { services: { auth, profiles, workspaces, workspaceDetail }, auth, profiles, workspaces, workspaceDetail };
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
