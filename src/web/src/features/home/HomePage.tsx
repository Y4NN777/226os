import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useNavigate } from '@tanstack/react-router';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useSession } from '../../app/session';
import { Djeli } from '../../components/Djeli';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import {
  BookIcon,
  CompassIcon,
  HammerIcon,
  HelpIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
  type SvgIcon,
} from '../../components/icons';
import { List } from '../../components/List';
import { LoadingState } from '../../components/LoadingState';
import { personName } from '../../components/personName';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from '../assistant/AssistantProvider';
import { ProjectGrid } from '../build/ProjectCard';
import { Weave } from '../landing/weave';
import { inCountry } from '../connect/place';
import {
  useHomeArticles,
  useHomeProjects,
  useHomeQuestions,
  useHomeResources,
  useInterests,
  useMyQuestions,
  useOwnProjects,
  useQuestionsToHelp,
} from './queries';
import { ArticleRow, OwnProjectRow, QuestionRow, ResourceRow } from './rows';
import { byTrade, examplesFor, subjectsOfTrade, trades, useTrade, type TradeId } from './trades';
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
  order = (items) => items,
  render,
  renderAll,
}: {
  icon: SvgIcon;
  title: string;
  more: { href: string; label: string };
  result: LiveQuery<T>;
  empty: string;
  /** Changes the order of the entries, never their number. */
  order?: (items: readonly T[]) => readonly T[];
} & (
  | { render: (item: T) => ReactNode; renderAll?: undefined }
  /** For entries that are not rows: the whole list, named by the section. */
  | { render?: undefined; renderAll: (items: readonly T[], label: string) => ReactNode }
)) {
  const headingId = useId();
  let body: ReactNode;
  if (result.isPending) {
    body = <LoadingState />;
  } else if (result.error || !result.data) {
    body = <ErrorState error={result.error} onRetry={() => void result.refetch()} />;
  } else if (result.data.items.length === 0) {
    body = <EmptyState title={empty} icon={icon} headingLevel={3} />;
  } else {
    const items = order(result.data.items);
    body = renderAll ? (
      renderAll(items, title)
    ) : (
      <List label={title}>{items.map((item) => render(item))}</List>
    );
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

/**
 * The one question of the home page: the problem, in words. Search it, or take it to the assistant. The trade above it
 * puts what belongs to it first in the sections below, and gives examples of that field.
 */
function Composer({
  name,
  trade,
  onTrade,
}: {
  name: string;
  trade: TradeId | null;
  onTrade: (trade: TradeId | null) => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { open } = useAssistant();
  const headingId = useId();
  const [value, setValue] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const search = () => {
    const q = Array.from(value.trim()).slice(0, SEARCH_MAX_LENGTH).join('');
    void navigate({ to: '/recherche', search: q ? { q } : {} });
  };
  return (
    <section className="feed-hero" aria-labelledby={headingId}>
      <span className="feed-weave" aria-hidden="true">
        <Weave name="Open Stack" subjects={subjectsOfTrade(trade)} width={360} height={420} />
      </span>
      <h1 id={headingId}>{t('feed.hello', { name })}</h1>
      <div className="feed-trades" role="group" aria-label={t('feed.trade.label')}>
        {trades.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === trade}
            onClick={() => {
              onTrade(id === trade ? null : id);
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <form
        ref={form}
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
            icon={<Djeli size="mini" />}
          />
        </div>
      </form>
      <ul className="feed-examples" aria-label={t('feed.ex.label')}>
        {examplesFor(trade).map((key) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => {
                setValue(t(key));
                form.current?.querySelector('textarea')?.focus();
              }}
            >
              {t(key)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The member home: your projects, projects to join, articles, questions, then the catalogue of your country. Choosing a
 * trade changes the order inside the sections and hides nothing.
 */
export function HomePage() {
  const { t, locale } = useI18n();
  const session = useSession();
  const user = session.data?.user;
  const name = user ? personName(user).name : '';
  const [trade, chooseTrade] = useTrade();
  const { isReady, username, skills, country } = useInterests();
  const mine = useMyQuestions(username);
  const own = useOwnProjects(username);
  const help = useQuestionsToHelp(skills, username);
  const helps = help.items.length > 0;
  const latest = useHomeQuestions(isReady && !help.isPending && !helps);
  const resources = useHomeResources(country, isReady);
  const projects = useHomeProjects();
  const articles = useHomeArticles();
  const ownItems = own.data?.items ?? [];
  const toJoin = byTrade(
    trade,
    (projects.data?.items ?? []).filter((project) => project.owner.username !== username),
    (project) => project.technologies,
  );

  return (
    <div className="feed-page">
      <Composer name={name} trade={trade} onTrade={chooseTrade} />

      {ownItems.length > 0 ? (
        <LiveSection
          icon={HammerIcon}
          title={t('feed.own.title')}
          more={{ href: `/profils/${username ?? ''}`, label: t('feed.mine.more') }}
          result={own}
          empty=""
          render={(project) => <OwnProjectRow key={project.id} project={project} />}
        />
      ) : null}

      <LiveSection
        icon={UsersIcon}
        title={t('feed.projects.title')}
        more={{ href: '/build', label: t('feed.projects.more') }}
        result={{
          data: projects.data ? { items: toJoin } : undefined,
          error: projects.error,
          isPending: projects.isPending,
          refetch: projects.refetch,
        }}
        empty={t('feed.projects.empty')}
        renderAll={(items, label) => <ProjectGrid label={label} projects={items} />}
      />

      {isReady && !own.isPending && ownItems.length === 0 ? (
        <section className="feed-show">
          <div>
            <h2>{t('feed.show.title')}</h2>
            <p>{t('feed.show.body')}</p>
          </div>
          <Button variant="secondary" label={t('feed.show.action')} href="/build" />
        </section>
      ) : null}

      <LiveSection
        icon={BookIcon}
        title={t('feed.learn.title')}
        more={{ href: '/apprendre', label: t('feed.learn.more') }}
        result={articles}
        order={(items) => byTrade(trade, items, (article) => article.tags)}
        empty={t('feed.learn.empty')}
        render={(article) => <ArticleRow key={article.id} article={article} />}
      />

      <LiveSection
        icon={HelpIcon}
        title={t(helps ? 'feed.help.title' : 'feed.questions.title')}
        more={{ href: '/solve', label: t('feed.questions.more') }}
        result={
          helps ? { data: help, error: null, isPending: false, refetch: () => undefined } : latest
        }
        order={(items) => byTrade(trade, items, (question) => question.tags)}
        empty={t('feed.questions.empty')}
        render={(question) => <QuestionRow key={question.id} question={question} />}
      />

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
        icon={CompassIcon}
        title={
          country
            ? t('feed.catalog.country', { place: inCountry(country, locale) })
            : t('feed.catalog.title')
        }
        more={{ href: '/discover', label: t('feed.catalog.more') }}
        result={resources}
        order={(items) =>
          byTrade(trade, items, (item) => [
            item.category,
            ...item.sdk_languages.map((sdk) => sdk.language),
          ])
        }
        empty={t('feed.catalog.empty')}
        render={(item) => <ResourceRow key={item.id} resource={item} />}
      />
    </div>
  );
}
