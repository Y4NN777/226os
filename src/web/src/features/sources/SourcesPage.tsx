import { Link } from '@astryxdesign/core/Link';
import { useSearch } from '@tanstack/react-router';
import { CountryCode } from '../../components/CountryCode';
import { EmptyState } from '../../components/EmptyState';
import { LangCode } from '../../components/LangCode';
import { Meta, MetaItem } from '../../components/Meta';
import { PageHeader } from '../../components/PageHeader';
import { RouterAnchor } from '../../components/RouterAnchor';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { useTrade } from '../home/trades';
import { Outside } from '../industry/Outside';
import '../industry/industry.css';
import { industryThemes } from '../industry/routeSearch';
import { sourcesHref, validateSourcesSearch } from './routeSearch';
import {
  byProfession,
  pick,
  professions,
  sourceLangs,
  type Profession,
  type Source,
} from './sources';

const labelOf = (profession: Profession): MessageKey =>
  profession === 'architecture'
    ? 'sources.profession.architecture'
    : profession === 'africa'
      ? 'industry.theme.africa'
      : `feed.trade.${profession}`;

/** The form that shares a reading, with the theme of the profession when there is one. */
function shareHref(profession: Profession): string {
  const theme = industryThemes.find((known) => known === profession);
  const search = new URLSearchParams({ ...(theme ? { theme } : {}), partager: 'oui' });
  return `/apprendre/a-suivre?${search.toString()}`;
}

/** One filter, as links that keep the other one. */
function Filter({
  label,
  choices,
}: {
  label: string;
  choices: readonly { key: string; text: string; href: string; isCurrent: boolean }[];
}) {
  return (
    <nav aria-label={label}>
      <ul className="industry-chips">
        {choices.map(({ key, text, href, isCurrent }) => (
          <li key={key}>
            <RouterAnchor
              href={href}
              className="industry-chip"
              aria-current={isCurrent ? 'true' : undefined}
            >
              {text}
            </RouterAnchor>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Rows({ items, profession }: { items: readonly Source[]; profession: Profession }) {
  const { t, locale } = useI18n();
  return (
    <ul className="ui-list" aria-label={t(labelOf(profession))}>
      {items.map((one) => (
        <li key={one.url} className="ui-row">
          <div className="ui-row-main">
            <h3 className="ui-row-title">
              <Outside href={one.url} className="ui-row-link">
                {one.name}
              </Outside>
            </h3>
            <p className="industry-about">{one.about[locale]}</p>
            <Meta>
              <MetaItem>
                <LangCode lang={one.lang} />
              </MetaItem>
              {one.country ? (
                <MetaItem>
                  <CountryCode code={one.country} withName />
                </MetaItem>
              ) : null}
              <MetaItem>
                <Link
                  href={shareHref(profession)}
                  aria-label={t('sources.share.from', { name: one.name })}
                >
                  {t('sources.share')}
                </Link>
              </MetaItem>
            </Meta>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** `/apprendre/ou-s-informer`: a curated list of plain links (ADR-0020, part C). Nothing is fetched or recorded. */
export function SourcesPage() {
  const { t } = useI18n();
  const { metier, langue } = validateSourcesSearch(
    useSearch({ from: '/app/apprendre/ou-s-informer' }),
  );
  const [trade] = useTrade();
  const groups = metier
    ? [
        {
          profession: metier,
          items: pick({ profession: metier, ...(langue ? { lang: langue } : {}) }),
        },
      ]
    : byProfession(langue, trade);
  const keepLang = langue ? { langue } : {};
  const keepProfession = metier ? { metier } : {};
  return (
    <>
      <PageHeader
        title={t('sources.title')}
        lead={t('sources.lead')}
        breadcrumbs={[
          { label: t('learn.title'), href: '/apprendre' },
          { label: t('sources.title') },
        ]}
      />
      <Filter
        label={t('sources.profession')}
        choices={[
          { key: 'all', text: t('sources.all'), href: sourcesHref(keepLang), isCurrent: !metier },
          ...professions.map((one) => ({
            key: one,
            text: t(labelOf(one)),
            href: sourcesHref({ metier: one, ...keepLang }),
            isCurrent: one === metier,
          })),
        ]}
      />
      <Filter
        label={t('sources.lang')}
        choices={[
          {
            key: 'all',
            text: t('sources.lang.all'),
            href: sourcesHref(keepProfession),
            isCurrent: !langue,
          },
          ...sourceLangs.map((one) => ({
            key: one,
            text: t(`learn.lang.${one}`),
            href: sourcesHref({ ...keepProfession, langue: one }),
            isCurrent: one === langue,
          })),
        ]}
      />
      {groups.map(({ profession, items }) =>
        items.length > 0 ? (
          <Section key={profession} title={t(labelOf(profession))}>
            <Rows items={items} profession={profession} />
          </Section>
        ) : (
          <EmptyState
            key={profession}
            title={t('sources.empty')}
            description={t('sources.empty.body')}
          />
        ),
      )}
    </>
  );
}
