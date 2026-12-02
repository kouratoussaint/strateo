import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices } from '../app/services';
import { useCurrentUser } from '../auth/AuthProvider';
import type { AppNotification } from './notifications';

export const unreadNotificationsKey = (userId: string) => ['notificationsUnread', userId] as const;
export const notificationsKey = (userId: string) => ['notifications', userId] as const;

/** Rappels créés et non lues comptées à l'ouverture, puis toutes les 30 minutes (pastille de l'en-tête). */
export const NOTIFICATIONS_REFRESH_MS = 30 * 60 * 1000;

export function useUnreadNotifications() {
  const user = useCurrentUser();
  const { notifications } = useServices();
  return useQuery({
    queryKey: unreadNotificationsKey(user.id),
    queryFn: () => notifications.refresh(),
    refetchInterval: NOTIFICATIONS_REFRESH_MS,
  });
}

export function useNotificationList() {
  const user = useCurrentUser();
  const { notifications } = useServices();
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: notificationsKey(user.id),
    queryFn: async () => {
      // Rappels à jour avant la liste ; la pastille suit le même compte.
      const unread = await notifications.refresh();
      queryClient.setQueryData(unreadNotificationsKey(user.id), unread);
      return notifications.list();
    },
  });
}

function useNotificationMutation<T>(fn: (input: T) => Promise<void>, patch: (list: readonly AppNotification[], input: T) => readonly AppNotification[]) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_v, input) => {
      const key = notificationsKey(user.id);
      const list = queryClient.getQueryData<readonly AppNotification[]>(key);
      if (list) {
        const next = patch(list, input);
        queryClient.setQueryData(key, next);
        queryClient.setQueryData(unreadNotificationsKey(user.id), next.filter((n) => n.readAt === null).length);
      }
      return queryClient.invalidateQueries({ queryKey: unreadNotificationsKey(user.id) });
    },
  });
}

export function useMarkNotificationsRead() {
  const { notifications } = useServices();
  const now = () => new Date().toISOString();
  return useNotificationMutation(
    (ids: readonly string[]) => notifications.markRead(ids),
    (list, ids) => list.map((n) => (ids.includes(n.id) && n.readAt === null ? { ...n, readAt: now() } : n)),
  );
}

export function useDismissNotification() {
  const { notifications } = useServices();
  return useNotificationMutation(
    (id: string) => notifications.dismiss(id),
    (list, id) => list.filter((n) => n.id !== id),
  );
}
