import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { RouterAnchor } from '../../components/RouterAnchor';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { FocusRegion } from '../identity/notices';
import { ReadingForm } from '../readings/ReadingForm';
import { ReadingList } from '../readings/ReadingList';
import { useReadings } from '../readings/queries';
import { signInHref } from '../solve/signIn';
import { IndustryList } from './IndustryList';
import './industry.css';
import { useIndustryLinks, type IndustryTheme } from './queries';
import { industryThemes, validateIndustrySearch } from './routeSearch';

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

/**
 * `/apprendre/a-suivre` (ADR-0020): what members recommend, then recent links to what openly licensed sources publish.
 * The second part may be switched off; the first one never depends on it.
 */
export function IndustryPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const session = useSession();
  const signedIn = session.data?.authenticated === true;
  const [hasShared, setHasShared] = useState(false);
  const { theme, partager } = validateIndustrySearch(
    useSearch({ from: '/app/apprendre/a-suivre' }),
  );
  const query = useIndustryLinks(theme);
  const links = query.data?.pages.flatMap((page) => page.items) ?? [];
  const readings = useReadings(theme);
  const shared = readings.data?.pages.flatMap((page) => page.items) ?? [];
  // Without a filter: what both lists hold, so that a theme chosen earlier keeps its neighbours.
  const everything = useReadings().data?.pages.flatMap((page) => page.items) ?? [];
  const offered = new Set<IndustryTheme>([
    ...(query.data?.pages.at(-1)?.themes ?? []),
    ...everything.map((reading) => reading.theme),
    ...(theme ? [theme] : []),
  ]);
  const themes = industryThemes.filter((known) => offered.has(known));
  const shareSearch = new URLSearchParams({ ...(theme ? { theme } : {}), partager: 'oui' });
  const shareHref = `${PATH}?${shareSearch.toString()}`;
  const isEmpty = query.isSuccess && readings.isSuccess && links.length + shared.length === 0;
  return (
    <>
      <PageHeader
        title={t('industry.title')}
        lead={t('industry.lead')}
        breadcrumbs={[
          { label: t('learn.title'), href: '/apprendre' },
          { label: t('industry.title') },
        ]}
        actions={
          session.isPending || (partager && signedIn) ? undefined : (
            <Button
              variant="primary"
              label={t(signedIn ? 'readings.share' : 'readings.signIn')}
              href={signedIn ? shareHref : signInHref(shareHref)}
            />
          )
        }
      />
      <p className="industry-elsewhere">
        <Link href="/apprendre/ou-s-informer">{t('sources.title')}</Link>
      </p>
      {hasShared && !partager ? (
        <FocusRegion role="status">
          <p className="readings-status">{t('readings.shared')}</p>
        </FocusRegion>
      ) : null}
      {partager && signedIn && !session.data?.user?.email_verified ? (
        <EmptyState
          title={t('readings.verify.title')}
          description={t('readings.verify.body')}
          actions={<Button label={t('readings.verify.action')} href="/verifier-email" />}
        />
      ) : null}
      {partager && session.data?.user?.email_verified ? (
        <ReadingForm
          {...(theme ? { theme } : {})}
          onDone={(shared) => {
            setHasShared(shared !== undefined);
            // A filter on another theme would hide what was just shared.
            const keepsFilter = theme && (!shared || shared === theme);
            void navigate({ to: PATH, search: keepsFilter ? { theme } : {} });
          }}
        />
      ) : null}
      {themes.length > 0 ? <Themes themes={themes} {...(theme ? { current: theme } : {})} /> : null}
      {query.isPending || readings.isPending ? <LoadingState /> : null}
      <ReadingList {...(theme ? { theme } : {})} />
      {links.length > 0 ? (
        <Section title={t('industry.list')}>
          <IndustryList links={links} />
        </Section>
      ) : null}
      {query.isError ? (
        <ErrorState
          error={query.error}
          onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())}
        />
      ) : null}
      {isEmpty ? (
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
