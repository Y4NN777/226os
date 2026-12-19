import { Button } from '@astryxdesign/core/Button';
import { useSearch } from '@tanstack/react-router';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { RouterAnchor } from '../../components/RouterAnchor';
import { useI18n } from '../../i18n/I18nProvider';
import { IndustryList } from './IndustryList';
import './industry.css';
import { useIndustryLinks, type IndustryTheme } from './queries';
import { validateIndustrySearch } from './routeSearch';

const PATH = '/apprendre/a-suivre';

/** The themes that have a link, as links that keep the choice in the address. */
function Themes({
  themes,
  current,
}: {
  themes: readonly IndustryTheme[];
  current?: IndustryTheme;
}) {
  const { t } = useI18n();
  const chip = (key: string, href: string, label: string, isCurrent: boolean) => (
    <li key={key}>
      <RouterAnchor
        href={href}
        className="industry-chip"
        aria-current={isCurrent ? 'true' : undefined}
      >
        {label}
      </RouterAnchor>
    </li>
  );
  return (
    <nav aria-label={t('industry.themes')}>
      <ul className="industry-chips">
        {chip('all', PATH, t('industry.theme.all'), !current)}
        {themes.map((theme) =>
          chip(theme, `${PATH}?theme=${theme}`, t(`industry.theme.${theme}`), theme === current),
        )}
      </ul>
    </nav>
  );
}

/** `/apprendre/a-suivre`: recent links to what openly licensed sources publish (ADR-0020). */
export function IndustryPage() {
  const { t } = useI18n();
  const { theme } = validateIndustrySearch(useSearch({ from: '/app/apprendre/a-suivre' }));
  const query = useIndustryLinks(theme);
  const links = query.data?.pages.flatMap((page) => page.items) ?? [];
  const themes = query.data?.pages.at(-1)?.themes ?? [];
  return (
    <>
      <PageHeader
        title={t('industry.title')}
        lead={t('industry.lead')}
        breadcrumbs={[
          { label: t('learn.title'), href: '/apprendre' },
          { label: t('industry.title') },
        ]}
      />
      {themes.length > 0 ? <Themes themes={themes} {...(theme ? { current: theme } : {})} /> : null}
      {query.isPending ? <LoadingState /> : null}
      {links.length > 0 ? <IndustryList links={links} /> : null}
      {query.isError ? (
        <ErrorState
          error={query.error}
          onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())}
        />
      ) : null}
      {query.isSuccess && links.length === 0 ? (
        <EmptyState title={t('industry.empty')} description={t('industry.empty.body')} />
      ) : null}
      {query.hasNextPage && !query.isError ? (
        <div className="industry-more">
          <Button
            label={t('industry.more')}
            isLoading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          />
        </div>
      ) : null}
      {links.length > 0 ? <p className="industry-note">{t('industry.note')}</p> : null}
    </>
  );
}
