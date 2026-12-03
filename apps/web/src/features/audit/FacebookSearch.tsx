import { Link2, LogIn, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useServices } from '../../app/services';
import { Alert, Button, TextField } from '../../components/ui';
import { SocialIcon } from '../../components/visual';
import { socialSearchMessage, SocialSearchError, type FacebookPage, type FacebookRead } from '../../data/social-search';

/** Attente de la fin de la connexion dans la fenêtre de Facebook (la connexion expire côté serveur après 10 minutes). */
const POLL_LIMIT_MS = 10 * 60_000;

const followers = (p: FacebookPage) =>
  p.followers === null ? 'abonnés : N/D' : `${p.followers.toLocaleString('fr-FR')} abonné${p.followers > 1 ? 's' : ''}`;

function PageList({
  pages,
  busy,
  label,
  onPick,
}: {
  pages: readonly FacebookPage[];
  busy: string | null;
  label: string;
  onPick: (p: FacebookPage) => void;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="font-semibold text-fg">
        {label}
      </h3>
      <ul className="flex flex-col gap-2">
        {pages.map((p) => (
          <li
            key={p.id}
            className="flex flex-col gap-2 rounded-card border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-3">
              <SocialIcon platform="Facebook" size={36} />
              <div className="min-w-0">
                <p className="font-semibold break-words text-fg">{p.name}</p>
                <p className="text-secondary text-fg-muted">
                  {[p.username ? `@${p.username}` : null, p.category, followers(p)].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              disabled={busy !== null}
              loading={busy === p.id}
              aria-label={`Auditer cette Page : ${p.name}`}
              onClick={() => onPick(p)}
            >
              Auditer cette Page
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Audit automatique d'une Page Facebook (ADR-0056). Deux voies : connecter la Page avec le compte qui la gère
 * (publications, réactions et vues uniques ; aucun mot de passe ne transite par Stratéo), ou lire une Page par son
 * adresse (données publiques, soumises à la validation de l'application par Meta).
 */
export function FacebookSearch({
  periodStart,
  periodEnd,
  onRead,
  pollMs = 2000,
}: {
  periodStart: string;
  periodEnd: string;
  onRead: (read: FacebookRead) => void;
  pollMs?: number;
}) {
  const { socialSearch } = useServices();
  const facebook = socialSearch.facebook;
  const [connection, setConnection] = useState<string | null>(null);
  const [loginUrl, setLoginUrl] = useState<string | null>(null);
  const [managed, setManaged] = useState<FacebookPage[] | null>(null);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FacebookPage[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = connection !== null && managed === null;
  const started = useRef(0);

  const fail = (e: unknown) => setError(socialSearchMessage('Facebook', e instanceof SocialSearchError ? e.kind : 'upstream'));

  // Interrogation jusqu'à la fin de la connexion dans la fenêtre de Facebook.
  useEffect(() => {
    if (!waiting || connection === null) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const pages = await facebook.pages(connection);
        if (!cancelled) setManaged(pages);
      } catch (e) {
        if (cancelled) return;
        if (e instanceof SocialSearchError && e.kind === 'pending' && Date.now() - started.current < POLL_LIMIT_MS) {
          timer = setTimeout(() => void poll(), pollMs);
          return;
        }
        setConnection(null);
        setLoginUrl(null);
        fail(e instanceof SocialSearchError && e.kind === 'pending' ? new SocialSearchError('expired') : e);
      }
    };
    timer = setTimeout(() => void poll(), pollMs);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, connection]);

  const connect = async () => {
    setError(null);
    setManaged(null);
    setBusy('connect');
    try {
      const login = await facebook.connect(window.location.origin);
      started.current = Date.now();
      setConnection(login.connection);
      setLoginUrl(login.url);
      window.open(login.url, 'strateo-facebook', 'popup,width=600,height=720');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    if (connection) void facebook.disconnect(connection).catch(() => undefined);
    setConnection(null);
    setLoginUrl(null);
    setManaged(null);
  };

  const read = async (page: FacebookPage, via: string | null) => {
    setError(null);
    setBusy(page.id);
    try {
      onRead(await facebook.read(page.id, periodStart, periodEnd, via));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const search = async () => {
    setError(null);
    setFound(null);
    if (query.trim().length < 2) {
      setError(socialSearchMessage('Facebook', 'invalid'));
      return;
    }
    setBusy('search');
    try {
      setFound(await facebook.search(query.trim()));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold text-fg">Connecter la Page (recommandé)</h3>
        <p className="text-fg-muted">
          Connectez-vous avec le compte Facebook qui gère la Page : Stratéo lit ses publications, réactions, commentaires, partages et vues
          uniques de la période. Vous vous connectez sur Facebook ; aucun mot de passe ne passe par Stratéo, et l’accès cesse au bout de 15
          minutes.
        </p>
        {connection === null ? (
          <Button
            onClick={() => void connect()}
            disabled={busy !== null}
            loading={busy === 'connect'}
            icon={<LogIn aria-hidden className="size-5" />}
          >
            Se connecter avec Facebook
          </Button>
        ) : null}
        {waiting ? (
          <div className="flex flex-col gap-2">
            <p role="status" className="text-fg">
              Terminez la connexion dans la fenêtre de Facebook ; vos Pages apparaîtront ici.
            </p>
            <p className="flex flex-wrap gap-3">
              {loginUrl ? (
                <a className="text-primary-fg underline underline-offset-4" href={loginUrl} target="_blank" rel="noopener noreferrer">
                  Rouvrir la fenêtre de Facebook
                </a>
              ) : null}
              <button type="button" className="text-primary-fg underline underline-offset-4" onClick={cancel}>
                Annuler
              </button>
            </p>
          </div>
        ) : null}
        {managed !== null && managed.length === 0 ? (
          <p role="status" className="text-fg">
            Aucune Page gérée par ce compte n’a été autorisée. Reconnectez-vous et cochez la Page à auditer.
          </p>
        ) : null}
        {managed !== null && managed.length > 0 ? (
          <PageList
            pages={managed}
            busy={busy}
            label={`${managed.length} Page${managed.length > 1 ? 's' : ''} gérée${managed.length > 1 ? 's' : ''}`}
            onPick={(p) => void read(p, connection)}
          />
        ) : null}
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="font-semibold text-fg">Ou lire une Page par son adresse</h3>
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <div className="flex-1">
            <TextField
              label="Adresse de la Page Facebook, @nom ou identifiant"
              value={query}
              maxLength={200}
              autoComplete="off"
              help="Données publiques seulement. Tant que Meta n’a pas validé l’application, seules les Pages dont l’administrateur est testeur sont lisibles."
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={busy !== null}
            loading={busy === 'search'}
            icon={<Link2 aria-hidden className="size-5" />}
          >
            Lire la Page
          </Button>
        </form>
        {found !== null && found.length === 0 ? (
          <p role="status" className="text-fg">
            Aucune Page trouvée à cette adresse.
          </p>
        ) : null}
        {found !== null && found.length > 0 ? (
          <PageList pages={found} busy={busy} label="Page trouvée" onPick={(p) => void read(p, null)} />
        ) : null}
      </section>

      {busy !== null && busy !== 'search' && busy !== 'connect' ? (
        <p role="status" className="flex items-center gap-2 text-fg-muted">
          <Search aria-hidden className="size-4" /> Lecture de la Page et des publications de la période…
        </p>
      ) : null}
      {error ? (
        <Alert tone="danger" title="Lecture de Facebook impossible">
          {error}
        </Alert>
      ) : null}
    </div>
  );
}
