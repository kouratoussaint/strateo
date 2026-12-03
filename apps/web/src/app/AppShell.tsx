import { Bell, CircleUserRound } from 'lucide-react';
import { useEffect, useRef, type RefObject } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Alert, Button, OfflineBanner } from '../components/ui';
import { useOnline } from '../offline/useOutbox';
import { useSound } from '../settings/PreferencesContext';
import { cn } from '../lib/cn';
import { useProfile } from '../data/useProfile';
import { useUnreadNotifications } from '../data/useNotifications';
import { useIsAdmin } from '../data/useAdmin';
import { usePublishedVersions } from '../data/useVersions';
import { APP_VERSION, pageControls, updateStatus } from '../data/versions';
import { navItems } from './navigation';
import { animatePageChange } from '../lib/motion';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex min-h-(--st-size-touch-min) items-center gap-3 rounded-button px-3 font-medium transition-colors duration-(--st-motion-tab) ease-out motion-reduce:transition-none',
    isActive ? 'st-nav-active text-on-primary' : 'text-fg-muted hover:bg-background hover:text-fg',
  );

/**
 * Changement de page sans rechargement : le focus passe au contenu principal (et la page défile jusqu'à lui), pour que
 * le clavier et les lecteurs d'écran repartent du début de la nouvelle page. Le premier affichage ne déplace rien ;
 * une ancre dans la même page (#…) non plus.
 */
function FocusMainOnNavigation({ page }: { page: RefObject<HTMLDivElement | null> }) {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    const from = previous.current;
    if (from === pathname) return;
    previous.current = pathname;
    document.getElementById('contenu')?.focus();
    // Entrée de la nouvelle page (ADR-0051) : onglet 180 ms, sous-écran 250 ms ; rien si le mouvement est réduit.
    animatePageChange(page.current, from, pathname);
  }, [pathname, page]);
  return null;
}

/** Coque de l'application connectée : en-tête, barre latérale (grand écran) ou barre inférieure (mobile). */
export function AppShell() {
  const profile = useProfile();
  const admin = useIsAdmin().data === true;
  const items = navItems(profile.data?.accountMode, admin);
  const page = useRef<HTMLDivElement>(null);
  return (
    <div className="flex min-h-screen flex-col">
      <FocusMainOnNavigation page={page} />
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface/85 px-(--st-screen-margin) backdrop-blur-md">
        <Link to="/" className="flex items-center gap-3 rounded-button" aria-label="Stratéo, accueil">
          <img src="/brand/symbole.svg" alt="" width={28} height={33} className="h-8 w-auto" />
          <span className="text-h3 font-semibold text-fg">Stratéo</span>
        </Link>
        <div className="flex items-center gap-1">
          <NotificationsLink />
          <Link
            to="/profil"
            className="grid size-(--st-size-touch-min) place-items-center rounded-full text-fg hover:bg-background"
            aria-label="Profil et paramètres"
          >
            <CircleUserRound aria-hidden className="size-7" />
          </Link>
        </div>
      </header>
      <div className="flex flex-1">
        <nav aria-label="Navigation principale" className="hidden w-60 shrink-0 border-r border-border bg-surface/60 p-3 lg:block">
          <ul className="flex flex-col gap-1">
            {items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink to={to} end={end} className={navLinkClass}>
                  <Icon aria-hidden className="size-5" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main id="contenu" tabIndex={-1} className="min-w-0 flex-1 px-(--st-screen-margin) pt-6 pb-28 lg:pb-10">
          <ConnectionBanner />
          <UpdateBanner />
          <div ref={page}>
            <Outlet />
          </div>
        </main>
      </div>
      <nav aria-label="Navigation principale mobile" className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/90 backdrop-blur-md lg:hidden">
        <ul className="flex justify-around">
          {items.map(({ to, label, short, icon: Icon, end }) => (
            <li key={to} className="min-w-0 flex-1">
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 text-center text-secondary font-medium [overflow-wrap:anywhere]',
                    isActive ? 'text-primary-fg' : 'text-fg-muted',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cn('grid h-8 w-full max-w-14 place-items-center rounded-full transition-colors', isActive ? 'st-nav-active text-on-primary' : '')}>
                      <Icon aria-hidden className="size-5" />
                    </span>
                    {short ?? label}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Hors connexion : seuls les enregistrements d'audit sont gardés sur l'appareil, le reste demande le réseau. */
/** Cloche de l'en-tête : pastille du nombre de notifications non lues (ADR-0037). */
function NotificationsLink() {
  const data = useUnreadNotifications().data;
  const unread = data ?? 0;
  // Nouvelle notification pendant l'utilisation : son « notification » si les sons sont activés (ADR-0051). Le premier
  // compte connu ne sonne pas.
  const play = useSound();
  const known = useRef<number | null>(null);
  useEffect(() => {
    if (data === undefined) return;
    if (known.current !== null && data > known.current) play('notification');
    known.current = data;
  }, [data, play]);
  return (
    <Link
      to="/notifications"
      className="relative grid size-(--st-size-touch-min) place-items-center rounded-full text-fg hover:bg-background"
      aria-label={unread > 0 ? `Notifications, ${unread} non lue${unread > 1 ? 's' : ''}` : 'Notifications'}
    >
      <Bell aria-hidden className="size-6" />
      {unread > 0 ? (
        <span aria-hidden className="absolute top-1.5 right-1.5 min-w-5 rounded-full bg-danger px-1 text-center text-secondary font-semibold leading-5 text-on-danger">
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </Link>
  );
}

/** Version qui n'est plus prise en charge (sous la version minimale publiée, ADR-0038) : rechargement proposé. */
function UpdateBanner() {
  const published = usePublishedVersions().data;
  const status = published ? updateStatus(APP_VERSION, published, 'web') : null;
  if (status?.kind !== 'required') return null;
  return (
    <Alert
      tone="warning"
      title="Nouvelle version de Stratéo"
      className="mx-auto mb-6 max-w-3xl"
      action={
        <Button variant="secondary" onClick={() => pageControls.reload()}>
          Recharger la page
        </Button>
      }
    >
      Cette version ({APP_VERSION}) n’est plus prise en charge : rechargez la page pour passer à la version {status.version} ou plus récente.
      Vos données enregistrées sont conservées.
    </Alert>
  );
}

function ConnectionBanner() {
  const online = useOnline();
  // Perte du réseau : son « offline » si les sons sont activés (ADR-0051), une fois par coupure.
  const play = useSound();
  const wasOnline = useRef(online);
  useEffect(() => {
    if (wasOnline.current && !online) play('offline');
    wasOnline.current = online;
  }, [online, play]);
  if (online) return null;
  return (
    <OfflineBanner className="mx-auto mb-6 max-w-3xl">
      Vous voyez les données déjà consultées sur cet appareil. Les audits, plans d’action et états des tâches que vous
      enregistrez y restent et seront envoyés dès le retour du réseau. Les autres modifications demandent une connexion.
    </OfflineBanner>
  );
}
