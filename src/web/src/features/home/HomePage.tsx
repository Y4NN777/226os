import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useNavigate } from '@tanstack/react-router';
import { useId, useState, type ReactNode } from 'react';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import {
  BookIcon,
  CompassIcon,
  HammerIcon,
  HelpIcon,
  SearchIcon,
  SparklesIcon,
  UserIcon,
  type SvgIcon,
} from '../../components/icons';
import { List } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from '../assistant/AssistantProvider';
import { inCountry } from '../connect/place';
import {
  useHomeArticles,
  useHomeProjects,
  useHomeQuestions,
  useHomeResources,
  useInterests,
  useMyQuestions,
  useQuestionsToHelp,
} from './queries';
import { ArticleRow, ProjectRow, QuestionRow, ResourceRow } from './rows';
import './home.css';

/** The search text is cut to this many characters (code points) before it is sent to the search page. */
const SEARCH_MAX_LENGTH = 100;

/** The slice of a TanStack query `LiveSection` needs. */
interface LiveQuery<T> {
  data: { items: readonly T[] } | undefined;
  error: unknown;
  isPending: boolean;
  refetch: () => unknown;
}

/** One section on live data: head with its "see all" link, then loading, error, empty or rows. */
function LiveSection<T>({
  icon,
  title,
  more,
  result,
  empty,
  render,
}: {
  icon: SvgIcon;
  title: string;
  more: { href: string; label: string };
  result: LiveQuery<T>;
  empty: string;
  render: (item: T) => ReactNode;
}) {
  const headingId = useId();
  let body: ReactNode;
  if (result.isPending) {
    body = <LoadingState />;
  } else if (result.error || !result.data) {
    body = <ErrorState error={result.error} onRetry={() => void result.refetch()} />;
  } else if (result.data.items.length === 0) {
    body = <EmptyState title={empty} icon={icon} headingLevel={3} />;
  } else {
    body = <List label={title}>{result.data.items.map(render)}</List>;
  }
  return (
    <section className="feed-section" aria-labelledby={headingId}>
      <div className="feed-head">
        <Icon icon={icon} color="secondary" />
        <Heading level={2} id={headingId}>
          {title}
        </Heading>
        <span className="feed-head-more">
          <Link href={more.href}>{more.label}</Link>
        </span>
      </div>
      {body}
    </section>
  );
}

/** The one question of the home page: what is blocking you. Search it, or take it to the assistant. */
function Composer({ name }: { name: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { open } = useAssistant();
  const headingId = useId();
  const [value, setValue] = useState('');
  const search = () => {
    const q = Array.from(value.trim()).slice(0, SEARCH_MAX_LENGTH).join('');
    void navigate({ to: '/recherche', search: q ? { q } : {} });
  };
  return (
    <section className="feed-hero" aria-labelledby={headingId}>
      <h1 id={headingId}>{t('feed.hello', { name })}</h1>
      <form
        className="feed-composer"
        onSubmit={(event) => {
          event.preventDefault();
          open(value);
        }}
      >
        <TextArea
          label={t('feed.composer.label')}
          isLabelHidden
          placeholder={t('feed.composer.placeholder')}
          rows={2}
          width="100%"
          value={value}
          onChange={setValue}
          onKeyDown={(event) => {
            // Enter sends the form; Shift+Enter, or an input method composing, stays in the text.
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (event.target instanceof HTMLTextAreaElement) event.target.form?.requestSubmit();
          }}
        />
        <div className="feed-composer-actions">
          <Button
            variant="ghost"
            label={t('feed.composer.search')}
            icon={<Icon icon={SearchIcon} />}
            onClick={search}
          />
          <Button
            type="submit"
            variant="primary"
            label={t('assistant.ask')}
            icon={<Icon icon={SparklesIcon} />}
          />
        </div>
      </form>
    </section>
  );
}

/**
 * The member home: what is blocking you, what moved on your questions, where you can help, then
 * content picked by your country and skills. Nothing is guessed: without a profile, the latest.
 */
export function HomePage() {
  const { t, locale } = useI18n();
  const session = useSession();
  const name = session.data?.user?.display_name ?? '';
  const { isReady, username, skills, country } = useInterests();
  const mine = useMyQuestions(username);
  const help = useQuestionsToHelp(skills, username);
  const helps = help.items.length > 0;
  const latest = useHomeQuestions(isReady && !help.isPending && !helps);
  const resources = useHomeResources(country, isReady);
  const [skill] = skills;
  const matching = useHomeProjects(skill, isReady && skill !== undefined);
  const matches = skill !== undefined && (matching.data?.items.length ?? 0) > 0;
  const anyProjects = useHomeProjects(
    undefined,
    isReady && (skill === undefined || (!matching.isPending && !matches)),
  );
  const articles = useHomeArticles();

  return (
    <div className="feed-page">
      <Composer name={name} />

      {mine.data && mine.data.items.length > 0 ? (
        <LiveSection
          icon={UserIcon}
          title={t('feed.mine.title')}
          more={{ href: `/profils/${username ?? ''}`, label: t('feed.mine.more') }}
          result={mine}
          empty=""
          render={(question) => <QuestionRow key={question.id} question={question} />}
        />
      ) : null}

      <LiveSection
        icon={HelpIcon}
        title={t(helps ? 'feed.help.title' : 'feed.questions.title')}
        more={{ href: '/solve', label: t('feed.questions.more') }}
        result={
          helps ? { data: help, error: null, isPending: false, refetch: () => undefined } : latest
        }
        empty={t('feed.questions.empty')}
        render={(question) => <QuestionRow key={question.id} question={question} />}
      />

      <LiveSection
        icon={BookIcon}
        title={t('feed.learn.title')}
        more={{ href: '/apprendre', label: t('feed.learn.more') }}
        result={articles}
        empty={t('feed.learn.empty')}
        render={(article) => <ArticleRow key={article.id} article={article} />}
      />

      <LiveSection
        icon={CompassIcon}
        title={
          country
            ? t('feed.catalog.country', { place: inCountry(country, locale) })
            : t('feed.catalog.title')
        }
        more={{ href: '/discover', label: t('feed.catalog.more') }}
        result={resources}
        empty={t('feed.catalog.empty')}
        render={(item) => <ResourceRow key={item.id} resource={item} />}
      />

      <LiveSection
        icon={HammerIcon}
        title={matches ? t('feed.projects.skill', { skill }) : t('feed.projects.title')}
        more={{ href: '/build', label: t('feed.projects.more') }}
        result={matches ? matching : anyProjects}
        empty={t('feed.projects.empty')}
        render={(project) => <ProjectRow key={project.id} project={project} />}
      />
    </div>
  );
}
