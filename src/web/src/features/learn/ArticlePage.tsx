import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Markdown } from '@astryxdesign/core/Markdown';
import { useOutlineFromMarkdown } from '@astryxdesign/core/Outline';
import { useParams } from '@tanstack/react-router';
import { useMemo } from 'react';
import { ApiError } from '../../api/http';
import { useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Meta } from '../../components/Meta';
import { NextCard } from '../../components/NextCard';
import { Illustration } from '../../components/Thumbnail';
import { TopicList } from '../../components/TopicTag';
import { Trail } from '../../components/Trail';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { useAssistantPage } from '../assistant/AssistantProvider';
import { codeParts } from '../assistant/CodeSample';
import { ReportButton } from '../moderation/ReportButton';
import { relatedPath } from '../related';
import { AssistantButton } from '../solve/AssistantButton';
import { DateText } from '../solve/present';
import { ShareLink } from '../solve/ShareLink';
import { Contents } from './Contents';
import './learn.css';
import { angleOf, AnglePill, AuthorLine } from './present';
import {
  useArticle,
  useArticleList,
  useSeriesDetails,
  useSeriesList,
  type Article,
  type ArticleSummary,
} from './queries';
import { Steps, stepsOf } from './Steps';

const relatedKey = {
  question: 'learn.article.question',
  resource: 'kind.resource',
  project: 'kind.project',
  article: 'kind.article',
  series: 'learn.related.series',
} as const satisfies Record<Article['related'][number]['type'], MessageKey>;

/** An article does not say which series it belongs to: the most recent ones are looked into, no more. */
const SERIES_LOOKED_INTO = 6;

function useSeriesOf(articleId: string) {
  const recent = useSeriesList({}).data?.pages[0]?.items.slice(0, SERIES_LOOKED_INTO) ?? [];
  const { byId } = useSeriesDetails(recent.map((series) => series.id));
  return [...byId.values()].find((series) =>
    series.lessons.some((step) => step.article_id === articleId),
  );
}

/** The closest articles: shared subjects first, then another angle. */
function closest(article: Article, others: readonly ArticleSummary[]): ArticleSummary[] {
  const score = (other: ArticleSummary) =>
    other.tags.filter((tag) => article.tags.includes(tag)).length +
    (other.type === article.type ? 0 : 0.5);
  return [...others].sort((a, b) => score(b) - score(a));
}

/** What to read once the article is finished: the next step, what it links to, then close articles. */
function NextReadings({
  article,
  series,
}: {
  article: Article;
  series: ReturnType<typeof useSeriesOf>;
}) {
  const { t } = useI18n();
  const steps = series ? stepsOf(series) : [];
  const next = steps[steps.findIndex((step) => step.article_id === article.id) + 1];
  const shown = new Set([
    article.id,
    ...steps.map((step) => step.article_id),
    ...article.related.map((link) => link.id),
  ]);
  const recent = useArticleList({}).data?.pages[0]?.items ?? [];
  const near = closest(
    article,
    recent.filter((item) => !shown.has(item.id)),
  ).slice(0, series ? 1 : 2);
  return (
    <div className="learn-next">
      {next ? (
        <NextCard
          href={`/apprendre/articles/${next.article_id}`}
          kicker={t('learn.article.next')}
          title={next.title}
          lang={series?.lang}
        />
      ) : null}
      {article.related.map((link) => (
        <NextCard
          key={`${link.type}-${link.id}`}
          href={relatedPath(link)}
          kicker={t(relatedKey[link.type])}
          title={link.title}
          lang={link.lang}
        />
      ))}
      {near.map((item) => (
        <NextCard
          key={item.id}
          href={`/apprendre/articles/${item.id}`}
          kicker={t(`kind.${angleOf(item.type)}`)}
          title={item.title}
          lang={item.lang}
        />
      ))}
      {/* Opens the question form with this article linked to it. */}
      <NextCard
        href={`/solve?link=article:${article.id}`}
        kicker={t('learn.article.other')}
        title={t('solve.ask')}
      />
    </div>
  );
}

function Detail({ article }: { article: Article }) {
  const { t, locale } = useI18n();
  const reader = useSession().data?.user;
  // The outline reads the same source as the body, so its links match the heading ids.
  const outline = useOutlineFromMarkdown(article.body_md);
  const sections = useMemo(() => {
    const top = Math.min(...outline.map((item) => item.level));
    return outline.filter((item) => item.level === top);
  }, [outline]);
  const series = useSeriesOf(article.id);
  const hasContents = sections.length > 1;
  const angle = t(`kind.${angleOf(article.type)}`);
  return (
    <div className="learn-page">
      <Trail
        steps={[
          { label: t('learn.title'), href: '/apprendre' },
          { label: angle, href: `/apprendre?type=${article.type}` },
        ]}
      />
      {/* The article keeps its own language whatever the interface language is; the interface parts
          inside it say theirs. */}
      <article lang={article.lang}>
        <header>
          <Illustration
            name={article.title}
            tags={article.tags}
            cover={article.cover}
            kind={angleOf(article.type)}
            isBanner
          />
          <h1>{article.title}</h1>
          {article.summary ? <p className="learn-lede">{article.summary}</p> : null}
          <div className="learn-page-meta" lang={locale}>
            <Meta>
              <AnglePill type={article.type} />
              {article.tags.length > 0 ? (
                <TopicList ids={article.tags} label={t('learn.form.tags')} />
              ) : null}
              <AuthorLine author={article.author} />
              {article.published_at ? <DateText iso={article.published_at} /> : null}
            </Meta>
          </div>
        </header>
        <div className={hasContents || series ? 'learn-cols has-aside' : 'learn-cols'}>
          <div>
            {/* Astryx Markdown: raw HTML never becomes elements, unsafe links stay text. */}
            <div className="learn-prose">
              {/* "## Section" is an h2 under the page h1, as the writing form teaches. */}
              <Markdown headingLevelStart={1} contentWidth="100%" components={codeParts}>
                {article.body_md}
              </Markdown>
            </div>
            <div lang={locale}>
              <div className="learn-after">
                <ShareLink />
                <AssistantButton label={t('learn.article.askDjeli')} />
                {reader && reader.id !== article.author.id ? (
                  <ReportButton
                    target={{ type: 'article', id: article.id }}
                    label={t('moderation.report')}
                    isTextShown
                  />
                ) : null}
              </div>
              <NextReadings article={article} series={series} />
            </div>
          </div>
          {hasContents || series ? (
            <aside className="learn-aside" lang={locale}>
              {series ? (
                <section className="learn-card">
                  <h2 lang={series.lang}>{series.title}</h2>
                  <Steps
                    steps={stepsOf(series)}
                    lang={series.lang}
                    label={t('learn.series.steps')}
                    current={article.id}
                  />
                </section>
              ) : null}
              {hasContents ? <Contents sections={sections} /> : null}
            </aside>
          ) : null}
        </div>
      </article>
    </div>
  );
}

/** One article: public to read, a 404 shows a not-found state. Its title is given to the assistant as the page being read. */
export function ArticlePage() {
  const { t } = useI18n();
  const { articleId } = useParams({ from: '/app/apprendre/articles/$articleId' });
  const article = useArticle(articleId);
  useAssistantPage(article.data?.title);

  if (article.isPending) return <LoadingState />;
  if (article.isError) {
    if (article.error instanceof ApiError && article.error.status === 404) {
      return (
        <EmptyState
          headingLevel={1}
          title={t('learn.article.notFound.title')}
          actions={<Button label={t('learn.article.back')} href="/apprendre" />}
        />
      );
    }
    return <ErrorState error={article.error} onRetry={() => void article.refetch()} />;
  }
  return <Detail article={article.data} />;
}
