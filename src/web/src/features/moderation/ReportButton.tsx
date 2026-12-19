import { Button } from '@astryxdesign/core/Button';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import { FlagIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import './moderation.css';
import { useReport, type ReportReason, type ReportTarget } from './queries';

const reasons = [
  'spam',
  'harassment',
  'private_data',
  'dangerous',
  'other',
] as const satisfies readonly ReportReason[];
const MAX_COMMENT = 500;

type Outcome = 'sent' | 'already';

function ReportForm({
  target,
  onDone,
  onCancel,
}: {
  target: ReportTarget;
  onDone: (outcome: Outcome) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const send = useReport(target);
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [comment, setComment] = useState('');
  const [isChecked, setChecked] = useState(false);
  const isTooLong = Array.from(comment.trim()).length > MAX_COMMENT;
  const submit = () => {
    if (send.isPending) return;
    setChecked(true);
    if (!reason || isTooLong) {
      focusFirstInvalid();
      return;
    }
    clear();
    const text = comment.trim();
    send.mutate(
      { reason, ...(text ? { comment: text } : {}) },
      {
        onSuccess: () => {
          onDone('sent');
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) onDone('already');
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
      <Heading level={2}>{t('moderation.report')}</Heading>
      <p>{t('moderation.report.intro')}</p>
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <Selector
        label={t('moderation.report.reason')}
        placeholder={t('moderation.report.reason.placeholder')}
        hasClear
        width="100%"
        options={reasons.map((value) => ({ value, label: t(`moderation.reason.${value}`) }))}
        value={reason}
        onChange={(value) => {
          setReason(reasons.find((known) => known === value) ?? null);
        }}
        {...errorStatus(isChecked && !reason ? t('moderation.report.reason.err') : undefined)}
      />
      <TextArea
        label={t('moderation.report.comment')}
        description={t('moderation.report.comment.hint')}
        rows={2}
        width="100%"
        value={comment}
        onChange={setComment}
        {...errorStatus(isChecked && isTooLong ? t('moderation.report.comment.err') : undefined)}
      />
      <div className="moderation-actions">
        <Button variant="ghost" label={t('moderation.cancel')} onClick={onCancel} />
        <Button
          type="submit"
          variant="primary"
          label={t('moderation.report')}
          isLoading={send.isPending}
        />
      </div>
    </form>
  );
}

/**
 * A quiet flag that opens a short form, then gives way to a confirmation. The caller shows it to a signed-in member, on
 * something that is not theirs; the server checks both.
 */
export function ReportButton({
  target,
  label,
  className,
  isTextShown = false,
}: {
  target: ReportTarget;
  label: string;
  className?: string;
  /** Writes the label beside the flag, where there is room for it. */
  isTextShown?: boolean;
}) {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const open = () => {
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
  };
  if (outcome) {
    return (
      <FocusRegion role="status">
        <span className="moderation-sent">{t(`moderation.report.${outcome}`)}</span>
      </FocusRegion>
    );
  }
  return (
    <>
      {isTextShown ? (
        <div>
          <Button
            variant="ghost"
            label={label}
            icon={<Icon icon={FlagIcon} size="sm" />}
            onClick={open}
          />
        </div>
      ) : (
        <IconButton
          {...(className ? { className } : {})}
          variant="ghost"
          size="sm"
          label={label}
          icon={<Icon icon={FlagIcon} size="sm" />}
          onClick={open}
        />
      )}
      <Dialog
        isOpen={isOpen}
        onOpenChange={close}
        purpose="form"
        width={480}
        aria-label={t('moderation.report')}
      >
        {isOpen ? <ReportForm target={target} onDone={setOutcome} onCancel={close} /> : null}
      </Dialog>
    </>
  );
}
