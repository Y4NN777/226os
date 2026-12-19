import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { useState } from 'react';
import { useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { Meta, MetaItem } from '../../components/Meta';
import { PersonLabel } from '../../components/PersonLabel';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { formatDate } from '../discover/present';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { ReportButton } from '../moderation/ReportButton';
import { Outside } from '../industry/Outside';
import type { IndustryTheme } from '../industry/queries';
import { useReadings, useRemoveReading, type SharedReading } from './queries';
import './readings.css';

function Row({
  reading,
  canReport,
  onRemove,
}: {
  reading: SharedReading;
  canReport: boolean;
  onRemove?: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <li className="ui-row">
      <div className="ui-row-main">
        <h3 className="ui-row-title" lang={reading.lang}>
          <Outside href={reading.url} className="ui-row-link" isMemberContent>
            {reading.title}
          </Outside>
        </h3>
        <p className="readings-host">{reading.host}</p>
        <p className="readings-reason" lang={reading.lang}>
          {reading.reason}
        </p>
        <Meta>
          <MetaItem>
            <span>
              {t('readings.by')} <PersonLabel person={reading.shared_by} />
            </span>
          </MetaItem>
          <MetaItem>{t(`industry.theme.${reading.theme}`)}</MetaItem>
          <MetaItem>
            <time dateTime={reading.created_at}>{formatDate(reading.created_at, locale)}</time>
          </MetaItem>
        </Meta>
      </div>
      {canReport ? (
        <div className="ui-row-aside">
          <ReportButton
            target={{ type: 'reading', id: reading.id }}
            label={t('moderation.report.reading', { title: reading.title })}
          />
        </div>
      ) : null}
      {onRemove ? (
        <div className="ui-row-aside">
          <IconButton
            variant="ghost"
            size="sm"
            label={t('readings.remove', { title: reading.title })}
            icon={<Icon icon="close" size="sm" />}
            onClick={onRemove}
          />
        </div>
      ) : null}
    </li>
  );
}

/** « Lectures partagées »: what members recommend, apart from the automatic links. Absent when there is nothing to say. */
export function ReadingList({ theme }: { theme?: IndustryTheme }) {
  const { t } = useI18n();
  const session = useSession();
  const query = useReadings(theme);
  const remove = useRemoveReading();
  const [leaving, setLeaving] = useState<SharedReading | null>(null);
  const me = session.data?.user?.id;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (items.length === 0 && !query.isError && !remove.isSuccess) return null;
  return (
    <Section title={t('readings.title')}>
      {remove.isError ? <FailureNotice error={remove.error} /> : null}
      {remove.isSuccess ? (
        <FocusRegion role="status">
          <p className="readings-status">{t('readings.removed')}</p>
        </FocusRegion>
      ) : null}
      {items.length > 0 ? (
        <ul className="ui-list" aria-label={t('readings.title')}>
          {items.map((reading) => (
            <Row
              key={reading.id}
              reading={reading}
              canReport={me !== undefined && reading.shared_by.id !== me}
              {...(me !== undefined && reading.shared_by.id === me
                ? {
                    onRemove: () => {
                      setLeaving(reading);
                    },
                  }
                : {})}
            />
          ))}
        </ul>
      ) : null}
      {query.isError ? (
        <ErrorState
          error={query.error}
          onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())}
        />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <div className="readings-more">
          <Button
            label={t('readings.more')}
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        </div>
      ) : null}
      <AlertDialog
        isOpen={leaving !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setLeaving(null);
        }}
        title={t('readings.remove.title')}
        description={t('readings.remove.body')}
        cancelLabel={t('readings.cancel')}
        actionLabel={t('readings.remove.confirm')}
        onAction={() => {
          if (leaving) remove.mutate(leaving.id);
          setLeaving(null);
        }}
      />
    </Section>
  );
}
