import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { useParams } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useSession } from '../../app/session';
import { ApiError } from '../../api/http';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { CheckCircleIcon, EditIcon, LinkIcon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { Meta } from '../../components/Meta';
import { NextCard } from '../../components/NextCard';
import { TopicList } from '../../components/TopicTag';
import { Trail } from '../../components/Trail';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistantPage } from '../assistant/AssistantProvider';
import { ReportButton } from '../moderation/ReportButton';
import { AnswerForm } from './AnswerForm';
import { AssistantButton } from './AssistantButton';
import { AcceptButton, useVote, VoteColumn, VoteError } from './Interactions';
import { SeeAlso } from './Near';
import { DateText, Person, QuestionState, useAnswerCount } from './present';
import { QuestionForm, type QuestionDraft } from './QuestionForm';
import {
  useAnswers,
  useInteractions,
  useQuestion,
  useQuestionList,
  useUpdateQuestion,
  type Answer,
  type Question,
  type QuestionUpdate,
  type QuestionWithTag,
} from './queries';
import { RichText } from './RichText';
import { ShareLink } from './ShareLink';
import { signInHref } from './signIn';
import './solve.css';

/** The merge patch holds only what changed, so an untouched field never overwrites a newer one. */
function diffOf(
  question: Question,
  draft: Pick<QuestionDraft, 'title' | 'body_md' | 'tags'>,
): QuestionUpdate {
  const patch: QuestionUpdate = {};
  if (draft.title !== question.title) patch.title = draft.title;
  if (draft.body_md !== question.body_md) patch.body_md = draft.body_md;
  if (draft.tags.join(',') !== question.tags.join(',')) patch.tags = draft.tags;
  return patch;
}

function EditQuestion({
  data,
  onDone,
  onReload,
}: {
  data: QuestionWithTag;
  onDone: () => void;
  onReload: () => void;
}) {
  const { t } = useI18n();
  const { question, etag } = data;
  const update = useUpdateQuestion(question.id);

  const submit = async (draft: QuestionDraft) => {
    const body = diffOf(question, draft);
    // Without an ETag the edit cannot be sent safely: answer like a stale version (reload prompt).
    if (!etag) throw new ApiError({ status: 412, code: 'PRECONDITION_FAILED' });
    await update.mutateAsync({ body, etag });
    onDone();
  };

  return (
    <QuestionForm
      mode="edit"
      initial={{
        title: question.title,
        body: question.body_md,
        tags: question.tags,
        lang: question.lang,
      }}
      submitLabel={t('solve.question.save')}
      onSubmit={submit}
      onCancel={onDone}
      isUnchanged={(draft) => Object.keys(diffOf(question, draft)).length === 0}
      failureNotice={(error) =>
        error instanceof ApiError && error.code === 'PRECONDITION_FAILED' ? (
          <div role="alert">
            <Banner
              status="warning"
              title={t('solve.stale.title')}
              description={t('solve.stale.body')}
              collapsible={false}
              endContent={<Button label={t('solve.stale.reload')} onClick={onReload} />}
            />
          </div>
        ) : undefined
      }
    />
  );
}

/** `new URL` in a try: URL.canParse is missing from Safari before 17. */
function parseUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** Answer sources: http(s) addresses become external links, anything else stays plain text. */
function Sources({ sources }: { sources: readonly string[] }) {
  const { t } = useI18n();
  const id = useId();
  if (sources.length === 0) return null;
  return (
    <div className="solve-sources">
      <p id={id} className="solve-sources-h">
        <Icon icon={LinkIcon} size="sm" />
        {t('solve.answer.sources')}
      </p>
      <ul aria-labelledby={id}>
        {sources.map((source) => {
          const url = parseUrl(source);
          const safe = url !== null && (url.protocol === 'https:' || url.protocol === 'http:');
          const label = safe ? `${url.host}${url.pathname === '/' ? '' : url.pathname}` : source;
          return (
            <li key={source}>
              {safe ? (
                <Link href={url.href} isExternalLink newTabLabel={t('solve.newTab')}>
                  {label}
                </Link>
              ) : (
                <Text type="supporting">{label}</Text>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AnswerItem({
  answer,
  title,
  questionId,
  interactive,
  canAccept,
  canReport,
}: {
  answer: Answer;
  /** Title of the question, which Djéli gets with the answer to adapt. */
  title: string;
  questionId: string;
  interactive: boolean;
  canAccept: boolean;
  /** Signed in, and not the author. */
  canReport: boolean;
}) {
  const { t } = useI18n();
  const { name } = usePerson(answer.author);
  const vote = useVote({
    target: 'answer',
    id: answer.id,
    score: answer.vote_score,
    viewerVote: answer.viewer_vote,
    questionId: answer.question_id,
  });
  return (
    <li className="solve-card solve-post">
      <VoteColumn vote={vote} interactive={interactive} />
      <div className="solve-post-main">
        <div className="solve-prose" lang={answer.lang}>
          <RichText markdown={answer.body_md} snippets={answer.snippets} />
        </div>
        <VoteError vote={vote} />
        <Sources sources={answer.sources} />
        <div className="solve-by">
          <Meta>
            <Person author={answer.author} />
            <DateText iso={answer.created_at} />
            {answer.is_accepted ? (
              <span className="solve-state is-solved">
                <CheckCircleIcon />
                {t('solve.answer.kept')}
              </span>
            ) : null}
          </Meta>
          <div className="solve-by-actions">
            <AssistantButton
              label={t('solve.adapt')}
              question={t('solve.adapt.question', { title })}
            />
            {canAccept ? (
              <AcceptButton
                questionId={questionId}
                answerId={answer.id}
                isAccepted={answer.is_accepted}
              />
            ) : null}
            {canReport ? (
              <ReportButton
                target={{ type: 'answer', id: answer.id }}
                label={t('moderation.report.answer', { name })}
              />
            ) : null}
          </div>
        </div>
      </div>
    </li>
  );
}

function Answers({
  questionId,
  title,
  count,
  interactive,
  canAccept,
  readerId,
}: {
  questionId: string;
  title: string;
  count: number;
  interactive: boolean;
  canAccept: boolean;
  /** The signed-in member, who can report the answers of the others. */
  readerId: string | undefined;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const answerCount = useAnswerCount();
  const answers = useAnswers(questionId);
  // The server already sends the accepted answer first; sorting keeps it so across pages. A vote between two pages can
  // move an answer into the next page: it is shown once, at its first position.
  const seen = new Set<string>();
  const items = (answers.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((answer) => !seen.has(answer.id) && Boolean(seen.add(answer.id)))
    .map((answer, index) => ({ answer, index }))
    .sort(
      (a, b) => Number(b.answer.is_accepted) - Number(a.answer.is_accepted) || a.index - b.index,
    )
    .map(({ answer }) => answer);
  if (answers.data && items.length === 0) {
    return (
      <section className="solve-card solve-waiting" aria-labelledby={headingId}>
        <h2 id={headingId}>{t('solve.answers.none')}</h2>
        <p className="solve-note">{t('solve.answers.none.hint')}</p>
        <AssistantButton label={t('solve.askDjeli')} question={title} />
      </section>
    );
  }
  return (
    <section className="solve-answers" aria-labelledby={headingId}>
      <h2 id={headingId}>{count > 0 ? answerCount(count) : t('solve.answers.title')}</h2>
      {answers.isPending ? <LoadingState /> : null}
      {answers.isError && !answers.data ? (
        <ErrorState error={answers.error} onRetry={() => void answers.refetch()} />
      ) : null}
      {items.length > 0 ? (
        <ul className="solve-answer-list" aria-label={t('solve.answers.title')}>
          {items.map((answer) => (
            <AnswerItem
              key={answer.id}
              answer={answer}
              title={title}
              questionId={questionId}
              interactive={interactive}
              canAccept={canAccept}
              canReport={readerId !== undefined && readerId !== answer.author.id}
            />
          ))}
        </ul>
      ) : null}
      {answers.hasNextPage ? (
        <div className="solve-more">
          <Button
            label={t('solve.more')}
            isLoading={answers.isFetchingNextPage}
            onClick={() => void answers.fetchNextPage()}
          />
        </div>
      ) : null}
    </section>
  );
}

/** The question after this one in the list of recent questions, then back to the first. */
function useNextQuestion(id: string): Question | undefined {
  const recent = useQuestionList({}).data?.pages[0]?.items ?? [];
  const next = recent[(recent.findIndex((item) => item.id === id) + 1) % recent.length];
  return next?.id === id ? undefined : next;
}

function QuestionPost({
  question,
  interactive,
  canReport,
  onEdit,
}: {
  question: Question;
  interactive: boolean;
  /** Signed in, and not the author. */
  canReport: boolean;
  /** Only for the author. */
  onEdit: (() => void) | undefined;
}) {
  const { t } = useI18n();
  const vote = useVote({
    target: 'question',
    id: question.id,
    score: question.vote_score,
    viewerVote: question.viewer_vote,
    questionId: question.id,
  });
  return (
    <article className="solve-card solve-post">
      <VoteColumn vote={vote} interactive={interactive} />
      <div className="solve-post-main">
        <div className="solve-prose" lang={question.lang}>
          <RichText markdown={question.body_md} snippets={question.snippets} />
        </div>
        <VoteError vote={vote} />
        {question.tags.length > 0 ? <TopicList ids={question.tags} /> : null}
        <div className="solve-by">
          <div className="solve-by-actions">
            {onEdit ? (
              <Button
                variant="ghost"
                label={t('solve.question.edit')}
                icon={<Icon icon={EditIcon} />}
                onClick={onEdit}
              />
            ) : null}
            <ShareLink />
            {canReport ? (
              <ReportButton
                target={{ type: 'question', id: question.id }}
                label={t('moderation.report')}
                isTextShown
              />
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * The question page: the question, its answers, votes and acceptance. Public to read; writing and voting need a
 * session, and the controls hide while the server answers 501. Only the author sees the edit button, and a 404
 * shows a not-found state. The title is given to the assistant as the page being read.
 */
export function QuestionPage() {
  const { t } = useI18n();
  const { questionId } = useParams({ from: '/app/questions/$questionId' });
  const session = useSession();
  const query = useQuestion(questionId);
  useAssistantPage(query.data?.question.title);
  const [editing, setEditing] = useState(false);
  const user = session.data?.authenticated ? session.data.user : null;
  const { available } = useInteractions();
  const interactive = user !== null && available;
  const next = useNextQuestion(questionId);

  if (query.isPending) {
    return (
      <div className="solve-page solve-page-state">
        <LoadingState />
      </div>
    );
  }
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <div className="solve-page solve-page-state">
          <EmptyState
            headingLevel={1}
            title={t('solve.question.notFound.title')}
            actions={<Button label={t('solve.question.back')} href="/solve" />}
          />
        </div>
      );
    }
    return (
      <div className="solve-page solve-page-state">
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  const { question, etag } = query.data;
  const isAuthor = user !== null && user.id === question.author.id;

  return (
    <div className="solve-page">
      <Trail steps={[{ label: t('nav.solve'), href: '/solve' }]} />
      {editing ? (
        <div className="solve-question-head">
          <h1>{t('solve.question.edit')}</h1>
          <EditQuestion
            data={query.data}
            onDone={() => {
              setEditing(false);
            }}
            onReload={() => void query.refetch()}
          />
        </div>
      ) : (
        <header className="solve-question-head">
          <h1 lang={question.lang}>{question.title}</h1>
          <Meta>
            <QuestionState question={question} />
            <Person author={question.author} />
            <DateText iso={question.created_at} />
          </Meta>
        </header>
      )}
      <div className="solve-cols">
        <div className="solve-main">
          {editing ? null : (
            <QuestionPost
              question={question}
              interactive={interactive && !isAuthor}
              canReport={user !== null && !isAuthor}
              onEdit={
                isAuthor && etag
                  ? () => {
                      setEditing(true);
                    }
                  : undefined
              }
            />
          )}
          <Answers
            questionId={question.id}
            title={question.title}
            count={question.answer_count}
            interactive={interactive}
            canAccept={interactive && isAuthor}
            readerId={user?.id}
          />
          {user ? (
            <section className="solve-card" aria-label={t('solve.answer.field')}>
              <AnswerForm questionId={question.id} />
            </section>
          ) : session.isPending ? null : (
            <div>
              <Button
                variant="primary"
                label={t('solve.answer.signIn')}
                href={signInHref(`/questions/${question.id}`)}
              />
            </div>
          )}
          {next ? (
            <NextCard
              href={`/questions/${next.id}`}
              kicker={t('solve.question.next')}
              title={next.title}
              lang={next.lang}
            />
          ) : null}
        </div>
        <aside className="solve-aside">
          <SeeAlso question={question} exclude={next ? [next.id] : []} />
        </aside>
      </div>
    </div>
  );
}
