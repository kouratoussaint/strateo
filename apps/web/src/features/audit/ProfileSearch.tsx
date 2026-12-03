import { Search } from 'lucide-react';
import { useId, useState } from 'react';
import { useServices } from '../../app/services';
import { Alert, Button, TextField } from '../../components/ui';
import type { Platform } from '../../data/social';
import {
  SEARCHABLE_PLATFORMS,
  SOCIAL_SEARCH_MESSAGES,
  SocialSearchError,
  type FacebookRead,
  type SocialChannel,
  type SocialRead,
} from '../../data/social-search';
import { SocialIcon } from '../../components/visual';
import { FacebookSearch } from './FacebookSearch';

/** Saisie et résultats gardés par l'assistant : on les retrouve en revenant à la recherche (ADR-0049). */
export type ProfileSearchMemory = { readonly query: string; readonly results: readonly SocialChannel[] | null };
export const EMPTY_SEARCH: ProfileSearchMemory = { query: '', results: null };

const count = (n: number, one: string, many: string) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

function stats(c: SocialChannel): string {
  const subscribers = c.subscribers === null ? 'abonnés masqués' : count(c.subscribers, 'abonné', 'abonnés');
  return c.videos === null ? subscribers : `${subscribers} · ${count(c.videos, 'vidéo', 'vidéos')}`;
}

/**
 * Audit automatique (ADR-0048) : la personne tape un nom, @nom ou l'adresse du profil, choisit parmi les résultats ;
 * les données publiques sont lues par l'API officielle du réseau et versées dans la saisie, vérifiée avant l'analyse.
 */
export function ProfileSearch({
  platform,
  periodStart,
  periodEnd,
  memory,
  onMemory,
  onRead,
  onFacebookRead,
  facebookPollMs,
}: {
  platform: Platform | '';
  periodStart: string;
  periodEnd: string;
  memory: ProfileSearchMemory;
  onMemory: (memory: ProfileSearchMemory) => void;
  onRead: (read: SocialRead) => void;
  onFacebookRead: (read: FacebookRead) => void;
  facebookPollMs?: number;
}) {
  const id = useId();
  const { socialSearch } = useServices();
  const { query, results } = memory;
  const [busy, setBusy] = useState<'search' | string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Réseau non précisé : la personne choisit le réseau à lire parmi ceux pris en charge.
  const [chosen, setChosen] = useState<'YouTube' | 'Facebook'>('YouTube');
  const target: Platform | null = platform === '' ? chosen : SEARCHABLE_PLATFORMS.includes(platform) ? platform : null;

  if (target === null) {
    return (
      <p className="text-fg-muted">
        La lecture automatique est disponible pour YouTube et Facebook. Pour {platform}, continuez : saisie guidée, capture d’écran ou export.
      </p>
    );
  }

  const chooser =
    platform === '' ? (
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium text-fg">Réseau à lire</legend>
        <div className="flex flex-wrap gap-2">
          {(['YouTube', 'Facebook'] as const).map((p) => (
            <label
              key={p}
              className={`inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-4 ${chosen === p ? 'border-primary bg-primary/10' : 'border-border'}`}
            >
              <input type="radio" name={`${id}-reseau`} value={p} checked={chosen === p} onChange={() => setChosen(p)} className="sr-only" />
              <SocialIcon platform={p} size={26} />
              <span className="font-medium text-fg">{p}</span>
            </label>
          ))}
        </div>
      </fieldset>
    ) : null;

  if (target === 'Facebook') {
    return (
      <div className="flex flex-col gap-4">
        {chooser}
        <FacebookSearch periodStart={periodStart} periodEnd={periodEnd} onRead={onFacebookRead} pollMs={facebookPollMs} />
      </div>
    );
  }

  const fail = (e: unknown) => setError(SOCIAL_SEARCH_MESSAGES[e instanceof SocialSearchError ? e.kind : 'upstream']);

  const search = async () => {
    setError(null);
    onMemory({ query, results: null });
    if (query.trim().length < 2) {
      setError(SOCIAL_SEARCH_MESSAGES.invalid);
      return;
    }
    setBusy('search');
    try {
      onMemory({ query, results: await socialSearch.search(target, query.trim()) });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const pick = async (channel: SocialChannel) => {
    setError(null);
    setBusy(channel.id);
    try {
      onRead(await socialSearch.read(target, channel.id, periodStart, periodEnd));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {chooser}
      <p className="text-fg-muted">
        Tapez le nom du profil {target}, son @nom ou son adresse, puis choisissez-le : ses données publiques sont lues par l’API officielle du réseau
        et préparées pour l’audit. Vous les vérifiez avant l’analyse. Aucun mot de passe n’est demandé.
      </p>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <div className="flex-1">
          <TextField
            label={`Nom du profil ${target}, @nom ou adresse`}
            value={query}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => onMemory({ query: e.target.value, results })}
          />
        </div>
        <Button type="submit" disabled={busy !== null} loading={busy === 'search'} icon={<Search aria-hidden className="size-5" />}>
          Rechercher
        </Button>
      </form>
      {busy === 'search' ? (
        <p role="status" className="text-fg-muted">
          Recherche en cours…
        </p>
      ) : null}
      {busy !== null && busy !== 'search' ? (
        <p role="status" className="text-fg-muted">
          Lecture du profil et des publications de la période…
        </p>
      ) : null}
      {error ? (
        <Alert tone="danger" title="Recherche impossible">
          {error}
        </Alert>
      ) : null}
      {results !== null && results.length === 0 ? (
        <p role="status" className="text-fg">
          Aucun profil trouvé. Essayez son @nom ou l’adresse exacte du profil.
        </p>
      ) : null}
      {results !== null && results.length > 0 ? (
        <section aria-labelledby={`${id}-resultats`} className="flex flex-col gap-2">
          <h3 id={`${id}-resultats`} className="font-semibold text-fg">
            {results.length} profil{results.length > 1 ? 's' : ''} trouvé{results.length > 1 ? 's' : ''}
          </h3>
          <ul className="flex flex-col gap-2">
            {results.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 rounded-button border border-border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold break-words text-fg">{c.name}</p>
                  <p className="text-secondary text-fg-muted">
                    {c.handle ? `${c.handle} · ` : ''}
                    {stats(c)}
                  </p>
                  {c.description ? <p className="line-clamp-2 text-secondary break-words text-fg-muted">{c.description}</p> : null}
                </div>
                <Button variant="secondary" disabled={busy !== null} aria-label={`Auditer ce profil : ${c.name}`} onClick={() => void pick(c)}>
                  Auditer ce profil
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
