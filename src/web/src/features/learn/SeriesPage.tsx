import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { useParams } from '@tanstack/react-router';
import { useId } from 'react';
import { ApiError } from '../../api/http';
import { ErrorState } from '../../components/ErrorState';
import { ArrowRightIcon, ClockIcon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { Meta, MetaItem } from '../../components/Meta';
import { Trail } from '../../components/Trail';
import { useI18n } from '../../i18n/I18nProvider';
import './learn.css';
import { AuthorLine, formatMinutes, isSingular } from './present';
import { useSeries, type TrainingSeries } from './queries';
import { Steps, stepsOf } from './Steps';

/** The length of the series, only when every step says how long it takes: never a partial sum. */
function totalMinutes(steps: TrainingSeries['lessons']): number | null {
  if (steps.length === 0) return null;
  let total = 0;
  for (const step of steps) {
    if (!step.duration_minutes) return null;
    total += step.duration_minutes;
  }
  return total;
}

function Detail({ series }: { series: TrainingSeries }) {
  const { t, locale } = useI18n();
  const titleId = useId();
  const steps = stepsOf(series);
  const first = steps[0];
  const total = totalMinutes(steps);
  const n = steps.length;
  return (
    <div className="learn-page">
      <Trail steps={[{ label: t('learn.title'), href: '/apprendre' }]} />
      <header>
        <h1 lang={series.lang}>{series.title}</h1>
        {series.summary ? (
          <p className="learn-lede" lang={series.lang}>
            {series.summary}
          </p>
        ) : null}
        <div className="learn-page-meta">
          <Meta>
            <MetaItem>
              {t(isSingular(n, locale) ? 'learn.series.count.one' : 'learn.series.count.many', {
                n,
              })}
            </MetaItem>
            {total !== null ? <MetaItem icon={ClockIcon}>{formatMinutes(total)}</MetaItem> : null}
            <AuthorLine author={series.author} />
          </Meta>
        </div>
      </header>
      {first ? (
        <section className="learn-card learn-series-card" aria-labelledby={titleId}>
          <h2 id={titleId}>{t('learn.series.steps')}</h2>
          <Steps steps={steps} lang={series.lang} label={t('learn.series.steps')} />
          <Button
            variant="primary"
            label={t('learn.feature.start')}
            href={`/apprendre/articles/${first.article_id}`}
            endContent={<Icon icon={ArrowRightIcon} />}
          />
        </section>
      ) : null}
    </div>
  );
}

/** One series of articles with its steps: public to read, a 404 shows a not-found state. */
export function SeriesPage() {
  const { t } = useI18n();
  const { seriesId } = useParams({ from: '/app/apprendre/formations/$seriesId' });
  const series = useSeries(seriesId);

  if (series.isPending) return <LoadingState />;
  if (series.isError) {
    if (series.error instanceof ApiError && series.error.status === 404) {
      return (
        <EmptyState
          headingLevel={1}
          title={t('learn.series.notFound.title')}
          actions={<Button label={t('learn.article.back')} href="/apprendre" />}
        />
      );
    }
    return <ErrorState error={series.error} onRetry={() => void series.refetch()} />;
  }
  return <Detail series={series.data} />;
}
