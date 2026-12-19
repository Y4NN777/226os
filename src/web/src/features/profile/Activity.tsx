import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import type { ReactNode } from 'react';
import { ErrorState } from '../../components/ErrorState';
import { List } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { ProjectGrid } from '../build/ProjectCard';
import { useOwnedProjects } from '../build/queries';
import { QuestionRow } from '../solve/QuestionRow';
import { useMemberQuestions } from '../solve/queries';

/** The few fields of an infinite list a section needs, whatever the item type. */
interface Feed<T> {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
  data: { pages: { items: T[] }[] } | undefined;
}

/** One kind of contribution. Nothing to show means no section: an empty box says nothing about a person. */
function Part<T>({
  title,
  feed,
  render,
}: {
  title: MessageKey;
  feed: Feed<T>;
  render: (items: readonly T[], label: string) => ReactNode;
}) {
  const { t } = useI18n();
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  if (feed.isPending || (feed.data && items.length === 0)) return null;
  return (
    <Section title={t(title)}>
      {items.length > 0 ? render(items, t(title)) : null}
      {feed.isError ? (
        <ErrorState
          error={feed.error}
          onRetry={() => {
            if (feed.data) feed.fetchNextPage();
            else feed.refetch();
          }}
        />
      ) : null}
      {feed.hasNextPage && !feed.isError ? (
        <HStack hAlign="center">
          <Button
            label={t('profile.more')}
            isLoading={feed.isFetchingNextPage}
            onClick={() => void feed.fetchNextPage()}
          />
        </HStack>
      ) : null}
    </Section>
  );
}

/**
 * What the person does here: their projects, what they answered, what they asked, one under the
 * other. A hidden or private profile answers empty pages, so it reads as nothing, never as an error.
 */
export function Activity({ username }: { username: string }) {
  const projects = useOwnedProjects(username, true);
  const answers = useMemberQuestions('answers_by', username, true);
  const questions = useMemberQuestions('author', username, true);
  return (
    <>
      {projects.isPending || answers.isPending || questions.isPending ? (
        <LoadingState rows={2} />
      ) : null}
      <Part
        title="profile.tab.projects"
        feed={projects}
        render={(items, label) => <ProjectGrid label={label} projects={items} />}
      />
      <Part
        title="profile.tab.answers"
        feed={answers}
        render={(items, label) => (
          <List label={label}>
            {items.map((question) => (
              <QuestionRow key={question.id} question={question} />
            ))}
          </List>
        )}
      />
      <Part
        title="profile.tab.questions"
        feed={questions}
        render={(items, label) => (
          <List label={label}>
            {items.map((question) => (
              <QuestionRow key={question.id} question={question} />
            ))}
          </List>
        )}
      />
    </>
  );
}
