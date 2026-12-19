import { Link } from '@astryxdesign/core/Link';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { IndustryList } from './IndustryList';
import { useIndustryLinks } from './queries';

/** How many links the section shows. */
const SHOWN = 4;

/** « À suivre » on another page (the member home): a few links and the way to all. Absent when there is nothing. */
export function IndustrySection() {
  const { t } = useI18n();
  const links = useIndustryLinks().data?.pages[0]?.items ?? [];
  if (links.length === 0) return null;
  return (
    <Section
      title={t('industry.title')}
      actions={<Link href="/apprendre/a-suivre">{t('industry.all')}</Link>}
    >
      <IndustryList links={links.slice(0, SHOWN)} headingLevel={3} />
    </Section>
  );
}
