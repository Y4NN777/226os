import type { components } from '../../api/schema';
import { ContentPill } from '../../components/ContentPill';
import { countryName } from '../../components/CountryCode';
import { MapPinIcon, MessageIcon } from '../../components/icons';
import { ListRow } from '../../components/List';
import { Meta, MetaItem } from '../../components/Meta';
import { StatusBadge, type StatusKind } from '../../components/StatusBadge';
import { Thumbnail } from '../../components/Thumbnail';
import { TopicList } from '../../components/TopicTag';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { categoryLabel } from '../discover/categories';
import { familiesOf } from '../discover/needs';
import { angleOf } from '../learn/present';
import { NeedsBadge, ProjectCover } from '../build/ProjectCard';

type Question = components['schemas']['Question'];
type Resource = components['schemas']['Resource'];
type Project = components['schemas']['Project'];
type Article = components['schemas']['ArticleSummary'];
type VerificationStatus = components['schemas']['VerificationStatus'];

/** Formats a timestamp as a medium date in UTC, so server and browser agree on the day. */
export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

/** How many countries a row names before it says « +n ». */
const ROW_COUNTRIES = 3;

/** Countries in words, in the language of the interface; never the bare codes. */
export function Countries({ codes }: { codes: readonly string[] }) {
  const { locale } = useI18n();
  const names = codes.slice(0, ROW_COUNTRIES).map((code) => countryName(code, locale));
  const more = codes.length - names.length;
  return (
    <MetaItem icon={MapPinIcon}>
      {names.join(', ')}
      {more > 0 ? ` +${String(more)}` : ''}
    </MetaItem>
  );
}

/** Verification as a status pill; claimed and disputed keep their own word. */
const verificationKind: Record<VerificationStatus, StatusKind> = {
  verified: 'verified',
  claimed: 'unverified',
  unverified: 'unverified',
  stale: 'stale',
  disputed: 'stale',
};

/** The verification badge of a resource or project. */
export function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  const { t } = useI18n();
  return <StatusBadge kind={verificationKind[status]} label={t(`feed.verification.${status}`)} />;
}

/** The first sentences of a Markdown text as plain words, for a two-line summary. */
export function plainExcerpt(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(#+|[-*+>]|\d+\.)[ \t]+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

/** A question as a list row: what is asked, then how many answered, the subjects and who asks. */
export function QuestionRow({ question }: { question: Question }) {
  const { t } = useI18n();
  const author = usePerson(question.author);
  const answers =
    question.answer_count === 0
      ? t('feed.row.noAnswer')
      : question.answer_count === 1
        ? t('feed.row.answers.one')
        : t('feed.row.answers.many', { n: question.answer_count });
  return (
    <ListRow
      title={question.title}
      href={`/questions/${question.id}`}
      lang={question.lang}
      lead={<Thumbnail name={question.title} tags={question.tags} kind="question" />}
      excerpt={plainExcerpt(question.body_md)}
      meta={
        <Meta>
          <span className={question.answer_count > 0 ? 'feed-answered' : 'feed-unanswered'}>
            <MetaItem icon={MessageIcon}>{answers}</MetaItem>
          </span>
          {question.tags.length > 0 ? <TopicList ids={question.tags.slice(0, 3)} /> : null}
          <MetaItem>{author.name}</MetaItem>
        </Meta>
      }
    />
  );
}

/** The thumbnail of a catalogue entry: its category colours the cloth, its first SDK language gives the logo. */
export function ResourceThumbnail({ resource }: { resource: Resource }) {
  return (
    <Thumbnail
      name={resource.name}
      tags={resource.sdk_languages.map((sdk) => sdk.language)}
      subjects={familiesOf(resource.category)}
      kind="resource"
    />
  );
}

/** A resource as a list row. */
export function ResourceRow({ resource }: { resource: Resource }) {
  const { t, locale } = useI18n();
  return (
    <ListRow
      title={resource.name}
      href={`/discover/${resource.id}`}
      lead={<ResourceThumbnail resource={resource} />}
      excerpt={resource.summary}
      meta={
        <Meta>
          <MetaItem>{categoryLabel(resource.category, t)}</MetaItem>
          {resource.countries.length > 0 ? <Countries codes={resource.countries} /> : null}
          <MetaItem>{t(`feed.verification.${resource.verification_status}`)}</MetaItem>
          <MetaItem>
            {t('feed.row.updated', { date: formatDate(resource.updated_at, locale) })}
          </MetaItem>
          {resource.provenance === 'demo' ? <MetaItem>{t('state.demo')}</MetaItem> : null}
        </Meta>
      }
    />
  );
}

/** One of the member's own projects: the row opens its channels, where the work happens. */
export function OwnProjectRow({ project }: { project: Project }) {
  return (
    <ListRow
      title={project.name}
      href={`/build/${project.id}?tab=channels`}
      lead={<ProjectCover project={project} size="mini" />}
      lang={project.lang}
      excerpt={project.summary ?? project.description}
      aside={<NeedsBadge count={project.open_needs_count} />}
    />
  );
}

/** An article as a list row: what it says, what it is for, its subjects and who wrote it. */
export function ArticleRow({ article }: { article: Article }) {
  const author = usePerson(article.author);
  return (
    <ListRow
      title={article.title}
      lead={
        <Thumbnail
          name={article.title}
          tags={article.tags}
          cover={article.cover}
          kind={angleOf(article.type)}
        />
      }
      href={`/apprendre/articles/${article.id}`}
      lang={article.lang}
      excerpt={article.summary}
      meta={
        <Meta>
          <ContentPill kind={angleOf(article.type)} />
          {article.tags.length > 0 ? <TopicList ids={article.tags.slice(0, 3)} /> : null}
          <MetaItem>{author.name}</MetaItem>
        </Meta>
      }
    />
  );
}
