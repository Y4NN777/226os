import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { useParams } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { ApiError } from '../../api/http';
import { ContentPill, type ContentKind } from '../../components/ContentPill';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { Trail } from '../../components/Trail';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistantPage } from '../assistant/AssistantProvider';
import type { MessageKey } from '../../i18n/messages';
import { relatedPath } from '../related';
import { categoryLabel } from './categories';
import { ErrorReport, ErrorReportToggle } from './ErrorReport';
import {
  countryName,
  formatDate,
  hostOf,
  kindKey,
  languageName,
  showsVerifiedDate,
  sourceStatus,
  statusKey,
  typeKey,
  type VerificationStatus,
} from './present';
import { useResource, useResourceSources } from './queries';
import type { Resource } from './region';
import { ResourceTile } from './ResourceTile';
import './discover.css';

const REPORT_PANEL = 'discover-report';

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <Link href={href} isExternalLink newTabLabel={t('discover.newTab')}>
      {children}
    </Link>
  );
}

/** A "Vérifié le …" phrase kept in one element, with a machine date. */
function DateText({ iso, labelKey }: { iso: string; labelKey: MessageKey }) {
  const { t, locale } = useI18n();
  return <time dateTime={iso}>{t(labelKey, { date: formatDate(iso, locale) })}</time>;
}

/** The verification status in words; green only when somebody checked. */
function Verification({ status }: { status: VerificationStatus }) {
  const { t } = useI18n();
  return (
    <span className={status === 'verified' ? 'discover-status is-verified' : 'discover-status'}>
      {t(statusKey[status])}
    </span>
  );
}

const relatedKind = {
  question: 'question',
  resource: 'resource',
  project: 'project',
  article: 'article',
  series: 'article',
} as const satisfies Record<Resource['related'][number]['type'], ContentKind>;

function Header({ resource }: { resource: Resource }) {
  const { t } = useI18n();
  const docsLabel = `${t('discover.detail.docs')} ${t('discover.newTab')}`;
  return (
    <PageHeader
      title={resource.name}
      media={<ResourceTile name={resource.name} category={resource.category} />}
      meta={
        <>
          {resource.provider.url ? (
            <ExternalLink href={resource.provider.url}>{resource.provider.name}</ExternalLink>
          ) : (
            <span>{resource.provider.name}</span>
          )}
          <span>{categoryLabel(resource.category, t)}</span>
          <Verification status={resource.verification_status} />
          {/* A demonstration entry always says so (C15). */}
          {resource.provenance === 'demo' ? <span>{t('discover.demo')}</span> : null}
        </>
      }
      actions={
        resource.docs_url ? (
          <Button
            variant="secondary"
            href={resource.docs_url}
            target="_blank"
            rel="noopener noreferrer"
            label={docsLabel}
            endContent={<Icon icon="externalLink" />}
          >
            {t('discover.detail.docs')}
            <VisuallyHidden>{` ${t('discover.newTab')}`}</VisuallyHidden>
          </Button>
        ) : undefined
      }
      lead={resource.summary}
    />
  );
}

/** The facts beside the text, then the way to report one that is wrong. */
function Facts({
  resource,
  isReportOpen,
  onToggleReport,
}: {
  resource: Resource;
  isReportOpen: boolean;
  onToggleReport: () => void;
}) {
  const { t, locale } = useI18n();
  const languages = resource.doc_languages.map((code) => languageName(code, locale)).join(', ');
  return (
    <Section title={t('discover.detail.facts')} isPanel>
      <dl className="ui-facts">
        {resource.countries.length > 0 ? (
          <>
            <dt>{t('discover.country.label')}</dt>
            <dd>{resource.countries.map((code) => countryName(code, locale)).join(', ')}</dd>
          </>
        ) : null}
        <dt>{t('discover.detail.kind')}</dt>
        <dd>{t(typeKey[resource.type])}</dd>
        {languages ? (
          <>
            <dt>{t('discover.detail.docLanguages')}</dt>
            <dd>{languages}</dd>
          </>
        ) : null}
        {resource.sdk_languages.length > 0 ? (
          <>
            <dt>{t('discover.detail.sdks')}</dt>
            <dd>
              <ul className="discover-inline-list">
                {resource.sdk_languages.map((sdk) => (
                  <li key={sdk.language}>
                    <ExternalLink href={sdk.url}>{sdk.name ?? sdk.language}</ExternalLink>
                  </li>
                ))}
              </ul>
            </dd>
          </>
        ) : null}
        <dt>{t('discover.detail.updated')}</dt>
        <dd>
          <time dateTime={resource.updated_at}>{formatDate(resource.updated_at, locale)}</time>
        </dd>
        {resource.last_verified_at && showsVerifiedDate(resource.verification_status) ? (
          <>
            <dt>{t('discover.detail.verified')}</dt>
            <dd>
              <time dateTime={resource.last_verified_at}>
                {formatDate(resource.last_verified_at, locale)}
              </time>
            </dd>
          </>
        ) : null}
      </dl>
      <ErrorReportToggle isOpen={isReportOpen} panelId={REPORT_PANEL} onToggle={onToggleReport} />
    </Section>
  );
}

function GoodToKnow({ items }: { items: readonly string[] }) {
  const { t } = useI18n();
  return (
    <Section title={t('discover.detail.limitations')} titleId="discover-limitations" isPanel>
      <ul className="discover-limits" aria-labelledby="discover-limitations">
        {items.map((limit) => (
          <li key={limit}>{limit}</li>
        ))}
      </ul>
    </Section>
  );
}

function Sources({ id }: { id: string }) {
  const { t } = useI18n();
  const sources = useResourceSources(id);
  return (
    <Section title={t('discover.sources.title')} titleId="discover-sources" isPanel>
      {sources.isPending ? <LoadingState /> : null}
      {sources.isError ? (
        <ErrorState error={sources.error} onRetry={() => void sources.refetch()} />
      ) : null}
      {sources.data && sources.data.items.length === 0 ? (
        <Text as="p" color="secondary">
          {t('discover.sources.none')}
        </Text>
      ) : null}
      {sources.data && sources.data.items.length > 0 ? (
        <ul className="discover-sources" aria-labelledby="discover-sources">
          {sources.data.items.map((source) => {
            const status = sourceStatus(source);
            return (
              <li key={source.id} className="discover-source">
                <span className="discover-source-main">
                  <ExternalLink href={source.url}>
                    {source.title ?? hostOf(source.url)}
                  </ExternalLink>
                  <Text type="supporting">{t(kindKey[source.kind])}</Text>
                </span>
                <span className="discover-source-aside">
                  <Verification status={status} />
                  {source.verified_at && showsVerifiedDate(status) ? (
                    <Text type="supporting">
                      <DateText iso={source.verified_at} labelKey="discover.verifiedOn" />
                    </Text>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Section>
  );
}

function Related({ links }: { links: Resource['related'] }) {
  const { t } = useI18n();
  return (
    <Section title={t('discover.detail.related')} isPanel>
      <ul className="discover-related">
        {links.map((link) => (
          <li key={`${link.type}-${link.id}`}>
            <ContentPill
              kind={relatedKind[link.type]}
              {...(link.type === 'series' ? { label: t('discover.related.series') } : {})}
            />
            <Link href={relatedPath(link)}>{link.title}</Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Detail({ resource }: { resource: Resource }) {
  const { t } = useI18n();
  const [isReportOpen, setReportOpen] = useState(false);
  const [isReportSent, setReportSent] = useState(false);
  return (
    <div className="ui-page discover-page">
      <Trail steps={[{ label: t('discover.title'), href: '/discover' }]} />
      <Header resource={resource} />
      <div className="discover-columns">
        <div>
          {resource.limitations && resource.limitations.length > 0 ? (
            <GoodToKnow items={resource.limitations} />
          ) : null}
          <Sources id={resource.id} />
        </div>
        <div>
          <Facts
            resource={resource}
            isReportOpen={isReportOpen}
            onToggleReport={() => {
              setReportOpen((open) => !open);
            }}
          />
          {isReportOpen ? (
            <ErrorReport
              id={REPORT_PANEL}
              resourceId={resource.id}
              sent={isReportSent}
              onSent={() => {
                setReportSent(true);
              }}
            />
          ) : null}
          {resource.related.length > 0 ? <Related links={resource.related} /> : null}
        </div>
      </div>
    </div>
  );
}

function ResourcePageState({ children }: { children: ReactNode }) {
  return <div className="ui-page discover-page">{children}</div>;
}

/** One resource with its sources and limitations. Public to read; members can report an error. A 404 shows a not-found state. */
export function ResourcePage() {
  const { t } = useI18n();
  const { resourceId } = useParams({ from: '/app/discover/$resourceId' });
  const resource = useResource(resourceId);
  useAssistantPage(resource.data?.name);

  if (resource.isPending) {
    return (
      <ResourcePageState>
        <LoadingState />
      </ResourcePageState>
    );
  }
  if (resource.isError) {
    if (resource.error instanceof ApiError && resource.error.status === 404) {
      return (
        <ResourcePageState>
          <EmptyState
            headingLevel={1}
            title={t('discover.notFound.title')}
            actions={<Button label={t('discover.back')} href="/discover" />}
          />
        </ResourcePageState>
      );
    }
    return (
      <ResourcePageState>
        <ErrorState error={resource.error} onRetry={() => void resource.refetch()} />
      </ResourcePageState>
    );
  }
  return <Detail resource={resource.data} />;
}
