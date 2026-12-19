import { MapPinIcon } from '../../components/icons';
import { ListRow } from '../../components/List';
import { Meta, MetaItem } from '../../components/Meta';
import { Thumbnail } from '../../components/Thumbnail';
import { useI18n } from '../../i18n/I18nProvider';
import { categoryLabel } from './categories';
import { familiesOf } from './needs';
import { countryName, formatDate, statusKey } from './present';
import type { Resource } from './region';

/** How many countries a row names before it counts the others. */
const ROW_COUNTRIES = 3;

/**
 * One catalogue entry as a row: woven picture with the logo of its first SDK language, name, summary, then one quiet line with the category, the
 * countries by name, the verification status and the last update.
 */
export function ResourceRow({ resource }: { resource: Resource }) {
  const { t, locale } = useI18n();
  const names = resource.countries.map((code) => countryName(code, locale));
  const isLong = names.length > ROW_COUNTRIES + 1;
  const shown = (isLong ? names.slice(0, ROW_COUNTRIES) : names).join(', ');
  return (
    <ListRow
      title={resource.name}
      href={`/discover/${resource.id}`}
      lead={
        <Thumbnail
          name={resource.name}
          tags={resource.sdk_languages.map((sdk) => sdk.language)}
          subjects={familiesOf(resource.category)}
          kind="resource"
        />
      }
      excerpt={resource.summary}
      meta={
        <Meta>
          <MetaItem>{categoryLabel(resource.category, t)}</MetaItem>
          {names.length > 0 ? (
            <MetaItem icon={MapPinIcon}>
              {isLong
                ? t('discover.countries.more', { names: shown, n: names.length - ROW_COUNTRIES })
                : shown}
            </MetaItem>
          ) : null}
          <MetaItem>{t(statusKey[resource.verification_status])}</MetaItem>
          {/* A demonstration entry always says so (C15). */}
          {resource.provenance === 'demo' ? <MetaItem>{t('discover.demo')}</MetaItem> : null}
          <MetaItem>
            <time dateTime={resource.updated_at}>
              {t('discover.updatedOn', { date: formatDate(resource.updated_at, locale) })}
            </time>
          </MetaItem>
        </Meta>
      }
    />
  );
}
