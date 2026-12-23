import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Link } from '@astryxdesign/core/Link';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { List, ListRow } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { personName } from '../../components/personName';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { FailureNotice } from '../identity/notices';
import { useFollows, useSetFollow, type Follow, type FollowTarget } from './queries';

/** One followed item, with the way out of it. */
function Row({
  target,
  name,
  href,
  excerpt,
}: {
  target: FollowTarget;
  name: string;
  href: string;
  excerpt?: string;
}) {
  const { t } = useI18n();
  const change = useSetFollow(target);
  return (
    <ListRow
      title={name}
      href={href}
      {...(excerpt ? { excerpt } : {})}
      {...(change.isError ? { above: <FailureNotice error={change.error} /> } : {})}
      asideCorner
      aside={
        <IconButton
          variant="ghost"
          size="sm"
          label={t('follow.stop.one', { name })}
          icon={<Icon icon="close" size="sm" />}
          isLoading={change.isPending}
          onClick={() => {
            change.mutate(false);
          }}
        />
      }
    />
  );
}

function rowOf({ project, person }: Follow) {
  if (project) {
    return (
      <Row
        key={project.id}
        target={{ kind: 'project', ref: project.id }}
        name={project.name}
        href={`/build/${project.id}`}
        excerpt={project.summary}
      />
    );
  }
  if (person) {
    return (
      <Row
        key={person.id}
        target={{ kind: 'person', ref: person.username }}
        name={personName(person).name}
        href={`/profils/${person.username}`}
      />
    );
  }
  return null;
}

/** One kind of follow. Absent when there is none. */
function Part({ title, query }: { title: string; query: ReturnType<typeof useFollows> }) {
  const { t } = useI18n();
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (items.length === 0 && !query.isError) return null;
  return (
    <Section title={title}>
      {items.length > 0 ? <List label={title}>{items.map(rowOf)}</List> : null}
      {query.isError ? (
        <ErrorState
          error={query.error}
          onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())}
        />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <HStack hAlign="center">
          <Button
            label={t('follow.more')}
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        </HStack>
      ) : null}
    </Section>
  );
}

/** `/suivis`: what the member follows. Only they can read it. */
export function FollowsPage() {
  const { t } = useI18n();
  const session = useSession();
  const isMember = session.data?.authenticated ?? false;
  const projects = useFollows('project', isMember);
  const people = useFollows('person', isMember);
  if (session.isPending) return <LoadingState />;
  if (!isMember) {
    return (
      <div className="ui-page">
        <PageHeader title={t('follow.title')} />
        <Link href="/connexion?next=%2Fsuivis" isStandalone>
          {t('follow.signIn')}
        </Link>
      </div>
    );
  }
  const isEmpty = [projects, people].every(
    (query) => query.isSuccess && query.data.pages.every((page) => page.items.length === 0),
  );
  return (
    <div className="ui-page">
      <PageHeader title={t('follow.title')} lead={t('follow.lead')} />
      {projects.isPending || people.isPending ? <LoadingState /> : null}
      {isEmpty ? (
        <EmptyState
          title={t('follow.empty')}
          description={t('follow.empty.body')}
          actions={<Button variant="primary" label={t('follow.empty.projects')} href="/build" />}
        />
      ) : null}
      <Part title={t('follow.projects')} query={projects} />
      <Part title={t('follow.people')} query={people} />
    </div>
  );
}
