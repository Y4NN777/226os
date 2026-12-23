import { Button } from '@astryxdesign/core/Button';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Meta, MetaItem } from '../../components/Meta';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { formatDate } from '../discover/present';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import './moderation.css';
import { useDecide, useReportedItems, type Decision, type ReportedItem } from './queries';

type Choice = Decision['decision'];
type Outcome = `moderation.done.${Choice}` | 'moderation.conflict';

/** Beyond this many characters the queue shows the start of a text: an article can hold fifty thousand. */
const TEXT_SHOWN = 600;

/** Plain text on purpose: no Markdown, no link, no image from something that was reported. */
function ReportedText({ text }: { text: string }) {
  const { t } = useI18n();
  const [isWhole, setWhole] = useState(text.length <= TEXT_SHOWN);
  const quote = useRef<HTMLQuoteElement>(null);
  return (
    <>
      <blockquote ref={quote} className="moderation-text" tabIndex={-1}>
        {isWhole ? text : `${text.slice(0, TEXT_SHOWN)}…`}
      </blockquote>
      {isWhole ? null : (
        <div>
          <Button
            variant="ghost"
            size="sm"
            label={t('moderation.text.more')}
            onClick={() => {
              setWhole(true);
              // The button goes away: the focus stays with the text it opened.
              quote.current?.focus();
            }}
          />
        </div>
      )}
    </>
  );
}

function Item({ item, onChoose }: { item: ReportedItem; onChoose: (choice: Choice) => void }) {
  const { t, locale } = useI18n();
  return (
    <li className="ui-row">
      <div className="ui-row-main">
        <Meta>
          <MetaItem>{t(`moderation.target.${item.target_type}`)}</MetaItem>
          <MetaItem>
            {item.report_count === 1
              ? t('moderation.count.one')
              : t('moderation.count.many', { count: item.report_count })}
          </MetaItem>
          {item.state === 'visible' ? null : (
            <MetaItem>{t(`moderation.state.${item.state}`)}</MetaItem>
          )}
        </Meta>
        {item.text ? <ReportedText text={item.text} /> : <p>{t('moderation.text.gone')}</p>}
        <ul className="moderation-reasons">
          {item.reports.map((report, index) => (
            <li key={`${report.created_at}-${String(index)}`}>
              <b>{t(`moderation.reason.${report.reason}`)}</b>{' '}
              <time dateTime={report.created_at}>{formatDate(report.created_at, locale)}</time>
              {report.comment ? <p>{report.comment}</p> : null}
            </li>
          ))}
        </ul>
        <div className="moderation-choices">
          {item.state === 'visible' ? (
            <Button
              variant="destructive"
              size="sm"
              label={t('moderation.hide')}
              onClick={() => {
                onChoose('hide');
              }}
            />
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            label={t('moderation.dismiss')}
            onClick={() => {
              onChoose('dismiss');
            }}
          />
        </div>
      </div>
    </li>
  );
}

function DecisionForm({
  item,
  choice,
  onDone,
  onCancel,
}: {
  item: ReportedItem;
  choice: Choice;
  onDone: (outcome: Outcome) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const decide = useDecide();
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [motive, setMotive] = useState('');
  const [isInvalid, setInvalid] = useState(false);
  const submit = () => {
    if (decide.isPending) return;
    const reason = motive.trim();
    const size = Array.from(reason).length;
    const isBad = size < 3 || size > 500;
    setInvalid(isBad);
    if (isBad) {
      focusFirstInvalid();
      return;
    }
    clear();
    decide.mutate(
      { reportId: item.report_id, decision: choice, reason },
      {
        onSuccess: () => {
          onDone(`moderation.done.${choice}`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) onDone('moderation.conflict');
          else report(error);
        },
      },
    );
  };
  return (
    <form
      ref={formRef}
      className="moderation-form"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Heading level={2}>{t(`moderation.${choice}.title`)}</Heading>
      <p>
        {t(choice === 'hide' ? `moderation.hide.${item.target_type}` : 'moderation.dismiss.body')}
      </p>
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <TextArea
        label={t('moderation.motive')}
        description={t('moderation.motive.hint')}
        rows={2}
        width="100%"
        value={motive}
        onChange={setMotive}
        {...errorStatus(isInvalid ? t('moderation.motive.err') : undefined)}
      />
      <div className="moderation-actions">
        <Button variant="ghost" label={t('moderation.cancel')} onClick={onCancel} />
        <Button
          type="submit"
          variant={choice === 'hide' ? 'destructive' : 'primary'}
          label={t(`moderation.${choice}`)}
          isLoading={decide.isPending}
        />
      </div>
    </form>
  );
}

/** `/moderation` (ADR-0021): the reported items, each alone. The role only decides what is drawn; the server decides. */
export function ModerationPage() {
  const { t } = useI18n();
  const session = useSession();
  const isModerator = session.data?.user?.roles.includes('moderator') ?? false;
  const queue = useReportedItems(isModerator);
  const [pending, setPending] = useState<{ item: ReportedItem; choice: Choice } | null>(null);
  const [outcome, setOutcome] = useState<{ key: Outcome; n: number } | null>(null);
  const close = () => {
    setPending(null);
  };
  if (session.isPending) return <LoadingState />;
  if (!isModerator) {
    return (
      <>
        <PageHeader title={t('moderation.title')} />
        <EmptyState
          title={t('moderation.restricted')}
          description={t('moderation.restricted.body')}
        />
      </>
    );
  }
  const items = queue.data?.items ?? [];
  return (
    <>
      <PageHeader title={t('moderation.title')} lead={t('moderation.lead')} />
      {outcome ? (
        <FocusRegion key={outcome.n} role="status">
          <p className="moderation-outcome">{t(outcome.key)}</p>
        </FocusRegion>
      ) : null}
      {queue.isPending ? <LoadingState /> : null}
      {queue.isError ? (
        <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />
      ) : null}
      {items.length > 0 ? (
        <Section title={t('moderation.queue')}>
          <ul className="ui-list" aria-label={t('moderation.queue')}>
            {items.map((item) => (
              <Item
                key={item.report_id}
                item={item}
                onChoose={(choice) => {
                  setPending({ item, choice });
                }}
              />
            ))}
          </ul>
        </Section>
      ) : null}
      {queue.isSuccess && items.length === 0 ? (
        <EmptyState title={t('moderation.empty')} description={t('moderation.empty.body')} />
      ) : null}
      <Dialog
        isOpen={pending !== null}
        onOpenChange={close}
        purpose="form"
        width={480}
        aria-label={t(`moderation.${pending?.choice ?? 'dismiss'}.title`)}
      >
        {pending ? (
          <DecisionForm
            {...pending}
            onCancel={close}
            onDone={(key) => {
              close();
              setOutcome((last) => ({ key, n: (last?.n ?? 0) + 1 }));
            }}
          />
        ) : null}
      </Dialog>
    </>
  );
}
