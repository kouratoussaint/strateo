import { IconTile } from '../components/visual';
import { Bell, CalendarClock, CloudUpload, X } from 'lucide-react';
import { Link } from 'react-router';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '../components/ui';
import type { AppNotification, NotificationType } from '../data/notifications';
import { dataErrorMessage } from '../data/messages';
import { useDismissNotification, useMarkNotificationsRead, useNotificationList } from '../data/useNotifications';
import { usePageTitle } from '../hooks/usePageTitle';

const ICONS: Partial<Record<NotificationType, typeof Bell>> = { task_due: CalendarClock, sync_completed: CloudUpload };

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

/** Centre de notifications (ADR-0037) : rappels des tâches à échéance et audits enregistrés après une reconnexion. */
export function NotificationsPage() {
  usePageTitle('Notifications');
  const list = useNotificationList();
  const markRead = useMarkNotificationsRead();
  const dismiss = useDismissNotification();
  const items = list.data ?? [];
  const unread = items.filter((n) => n.readAt === null);
  const actionError = markRead.error ?? dismiss.error;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="flex items-center gap-3 text-h1 font-semibold text-fg">
          <IconTile icon={Bell} tone="violet" size="lg" />
          Notifications
        </h1>
          <p className="text-fg-muted">
            Rappels des tâches de vos plans d’action (en retard ou à échéance demain) et audits enregistrés après une reconnexion.
          </p>
        </div>
        {unread.length > 0 ? (
          <Button variant="secondary" disabled={markRead.isPending} onClick={() => markRead.mutate(unread.map((n) => n.id))}>
            Tout marquer comme lu
          </Button>
        ) : null}
      </div>

      {actionError ? (
        <Alert tone="danger" title="Action impossible">
          {dataErrorMessage(actionError)}
        </Alert>
      ) : null}
      {list.isPending ? <Skeleton className="h-28 w-full" /> : null}
      {list.isLoadingError ? (
        <ErrorState titleAs="h2" title="Notifications indisponibles" description={dataErrorMessage(list.error)} onRetry={() => void list.refetch()} />
      ) : null}
      {list.data && items.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            icon={Bell}
            titleAs="h2"
            title="Aucune notification"
            description="Les rappels des tâches de vos plans d’action et les audits enregistrés après une reconnexion apparaîtront ici."
          />
        </Card>
      ) : null}
      {items.length > 0 ? (
        <ul className="flex flex-col gap-3" aria-label="Notifications">
          {items.map((n) => (
            <NotificationItem
              key={n.id}
              notification={n}
              busy={markRead.isPending || dismiss.isPending}
              onRead={() => markRead.mutate([n.id])}
              onDismiss={() => dismiss.mutate(n.id)}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function NotificationItem({
  notification: n,
  busy,
  onRead,
  onDismiss,
}: {
  notification: AppNotification;
  busy: boolean;
  onRead: () => void;
  onDismiss: () => void;
}) {
  const Icon = ICONS[n.type] ?? Bell;
  const unread = n.readAt === null;
  return (
    <li>
      <Card className={unread ? 'border-primary p-4' : 'p-4'}>
        <div className="flex gap-3">
          <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-fg-muted" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={unread ? 'font-semibold text-fg' : 'font-medium text-fg'}>{n.title}</h2>
              {unread ? <Badge tone="info">Non lue</Badge> : null}
            </div>
            {n.body ? <p className="break-words text-fg">{n.body}</p> : null}
            <p className="text-secondary text-fg-muted">
              <time dateTime={n.createdAt}>{dateFormat.format(new Date(n.createdAt))}</time>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {n.workspaceId ? (
                <Link to={`/espaces/${n.workspaceId}`} className="rounded-button px-2 py-1 font-medium text-primary-fg underline-offset-4 hover:underline">
                  Ouvrir l’espace
                </Link>
              ) : null}
              {unread ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={onRead} aria-label={`Marquer comme lue : ${n.title}`}>
                  Marquer comme lue
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                icon={<X aria-hidden className="size-5" />}
                onClick={onDismiss}
                aria-label={`Retirer : ${n.title}`}
              >
                Retirer
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </li>
  );
}
