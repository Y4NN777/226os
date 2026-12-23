import { IconButton } from '@astryxdesign/core/IconButton';
import { useQueryClient } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useSession } from '../../app/session';
import { BellIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { unreadKey, useUnread } from './queries';
import './notifications.css';

/** The way to the notifications, with how many are not read. Nothing for a visitor. */
export function Bell() {
  const { t } = useI18n();
  const isMember = useSession().data?.authenticated ?? false;
  const unread = useUnread(isMember).data?.unread ?? 0;
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // The bar stays while pages change: the number is read again with each page, when it is old enough.
  useEffect(() => {
    void queryClient.refetchQueries(
      { queryKey: unreadKey, stale: true, type: 'active' },
      { cancelRefetch: false },
    );
  }, [pathname, queryClient]);
  if (!isMember) return null;
  // The API stops at 100.
  const count = unread > 99 ? '99+' : String(unread);
  let label = t('notice.title');
  if (unread === 1) label = t('notice.bell.one');
  else if (unread > 1) label = t('notice.bell', { count });
  return (
    <span className="notice-bell">
      <IconButton variant="ghost" label={label} href="/notifications" icon={<BellIcon />} />
      {unread > 0 ? (
        <span className="notice-count" aria-hidden="true">
          {count}
        </span>
      ) : null}
    </span>
  );
}
