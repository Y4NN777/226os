import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { List, ListRow } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { useI18n } from '../../i18n/I18nProvider';
import { DateText } from '../build/present';
import { FailureNotice } from '../identity/notices';
import { useNotifications, useRead, useReadAll, type Notification } from './queries';
import './notifications.css';

/** Where a line leads: the question, or the page of the project where it happened. */
function hrefOf({ kind, question_id, project_id, channel_id }: Notification) {
  if (question_id) return `/questions/${question_id}`;
  const project = `/build/${project_id ?? ''}`;
  if (channel_id) return `${project}?tab=channels&channel=${channel_id}`;
  return kind === 'application_accepted' ? project : `${project}?tab=needs`;
}

function Row({ line, onOpen }: { line: Notification; onOpen: () => void }) {
  const { t } = useI18n();
  const what =
    line.events === 1
      ? t(`notice.${line.kind}.one`)
      : t(`notice.${line.kind}.many`, { count: line.events });
  return (
    <ListRow
      title={line.title}
      href={hrefOf(line)}
      onOpen={onOpen}
      headingLevel={2}
      subtitle={
        <>
          {line.read ? null : (
            <span className="notice-dot" role="img" aria-label={t('notice.unread')} />
          )}
          <span>{what}</span>
        </>
      }
      aside={<DateText iso={line.last_at} />}
      asideCorner
    />
  );
}

/** `/notifications`: what happened where the member takes part. Only they can read it. */
export function NotificationsPage() {
  const { t } = useI18n();
  const session = useSession();
  const isMember = session.data?.authenticated ?? false;
  const query = useNotifications(isMember);
  const read = useRead();
  const readAll = useReadAll();
  if (session.isPending) return <LoadingState />;
  if (!isMember) {
    return (
      <div className="ui-page">
        <PageHeader title={t('notice.title')} />
        <Link href="/connexion?next=%2Fnotifications" isStandalone>
          {t('notice.signIn')}
        </Link>
      </div>
    );
  }
  const lines = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [latest] = lines;
  return (
    <div className="ui-page">
      <PageHeader title={t('notice.title')} lead={t('notice.lead')} />
      <HStack gap={3} vAlign="center" wrap="wrap">
        {latest && lines.some((line) => !line.read) ? (
          <Button
            label={t('notice.readAll')}
            isLoading={readAll.isPending}
            onClick={() => {
              readAll.mutate(latest.last_at);
            }}
          />
        ) : null}
        <Link href="/parametres#notifications" isStandalone>
          {t('notice.settings')}
        </Link>
      </HStack>
      {readAll.isError ? <FailureNotice error={readAll.error} /> : null}
      {query.isPending ? <LoadingState /> : null}
      {query.isSuccess && lines.length === 0 ? (
        <EmptyState title={t('notice.empty')} description={t('notice.empty.body')} />
      ) : null}
      {lines.length > 0 ? (
        <List label={t('notice.title')}>
          {lines.map((line) => (
            <Row
              key={line.id}
              line={line}
              onOpen={() => {
                if (!line.read) read.mutate(line.id);
              }}
            />
          ))}
        </List>
      ) : null}
      {query.isError ? (
        <ErrorState
          error={query.error}
          onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())}
        />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <HStack hAlign="center">
          <Button
            label={t('notice.more')}
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        </HStack>
      ) : null}
    </div>
  );
}
