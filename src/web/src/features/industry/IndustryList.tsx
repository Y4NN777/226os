import { Meta, MetaItem } from '../../components/Meta';
import { useI18n } from '../../i18n/I18nProvider';
import { formatDate } from '../discover/present';
import './industry.css';
import type { IndustryLink } from './queries';

/** A link out of the site: a new tab, no referrer, and nothing recorded when it is followed. */
function Outside({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: string;
}) {
  const { t } = useI18n();
  return (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="industry-sr"> {t('shell.newTab')}</span>
    </a>
  );
}

/** Links as rows: the title in its own language, then who published it, under which licence, and when. */
export function IndustryList({
  links,
  headingLevel = 2,
}: {
  links: readonly IndustryLink[];
  headingLevel?: 2 | 3;
}) {
  const { t, locale } = useI18n();
  const Title = `h${String(headingLevel)}` as 'h2' | 'h3';
  return (
    <ul className="ui-list" aria-label={t('industry.list')}>
      {links.map((link) => (
        <li key={link.id} className="ui-row">
          <div className="ui-row-main">
            <Title className="ui-row-title" lang={link.lang}>
              <Outside href={link.url} className="ui-row-link">
                {link.title}
              </Outside>
            </Title>
            <Meta>
              <MetaItem>{link.source}</MetaItem>
              <MetaItem>
                <Outside href={link.license.url}>{link.license.name}</Outside>
              </MetaItem>
              <MetaItem>{t(`industry.theme.${link.theme}`)}</MetaItem>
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
