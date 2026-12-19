import { Link } from '@astryxdesign/core/Link';
import { LockIcon } from '../../components/icons';
import { Meta, MetaItem } from '../../components/Meta';
import { useI18n } from '../../i18n/I18nProvider';
import { useMe } from '../settings/useMe';

const fields = ['country', 'languages', 'skills', 'bio', 'github', 'portfolio'] as const;

/**
 * The fields nobody but the member sees, read from their own settings: all of them on a new
 * account, what they closed on an older one. Nothing while that is unknown or when all is open.
 */
export function PrivateFields() {
  const { t, locale } = useI18n();
  const visibility = useMe().data?.profile.field_visibility;
  const hidden = fields.filter((field) => visibility?.[field] === 'private');
  if (hidden.length === 0) return null;
  const names = hidden.map((field) => {
    const name = t(`profile.field.${field}`);
    return field === 'github' ? name : name.toLocaleLowerCase(locale);
  });
  const list = new Intl.ListFormat(locale === 'en' ? 'en-GB' : locale, {
    type: 'conjunction',
  }).format(names);
  return (
    <Meta>
      <MetaItem icon={LockIcon}>{t('profile.private', { fields: list })}</MetaItem>
      <Link href="/parametres#confidentialite">{t('profile.private.link')}</Link>
    </Meta>
  );
}
