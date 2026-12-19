import { Meta, MetaItem } from '../../components/Meta';
import { useI18n } from '../../i18n/I18nProvider';
import { FAMILY_COLORS, type TopicFamily } from '../../components/tagOptions';
import { formatDate } from '../discover/present';
import { Outside } from './Outside';
import type { IndustryLink, IndustryTheme } from './queries';
import './industry.css';

/** The family of subjects that gives each theme its colour. */
const families: Record<IndustryTheme, TopicFamily> = {
  africa: 'field',
  ai: 'agents',
  data: 'data',
  web: 'code',
  mobile: 'messaging',
  embedded: 'devices',
  blockchain: 'blockchain',
  security: 'security',
  infrastructure: 'infrastructure',
  'open-source': 'api',
  tools: 'maps',
};

/** Links as rows: the title in its own language, its theme, then who published it, under which licence, and when. */
export function IndustryList({ links }: { links: readonly IndustryLink[] }) {
  const { t, locale } = useI18n();
  return (
    <ul className="ui-list" aria-label={t('industry.list')}>
      {links.map((link) => (
        <li key={link.id} className="ui-row">
          <div className="ui-row-main">
            <h3 className="ui-row-title" lang={link.lang}>
              <Outside href={link.url} className="ui-row-link">
                {link.title}
              </Outside>
            </h3>
            <Meta>
              <span
                className="industry-theme"
                style={{ backgroundColor: FAMILY_COLORS[families[link.theme]] }}
              >
                {t(`industry.theme.${link.theme}`)}
              </span>
              <MetaItem>{link.source}</MetaItem>
              <MetaItem>
                <Outside href={link.license.url}>{link.license.name}</Outside>
              </MetaItem>
              <MetaItem>
                <time dateTime={link.published_at}>{formatDate(link.published_at, locale)}</time>
              </MetaItem>
            </Meta>
          </div>
        </li>
      ))}
    </ul>
  );
}
