import { useI18n } from '../../i18n/I18nProvider';
import './industry.css';

/**
 * A link out of the site: a new tab, no referrer, and nothing recorded when it is followed. `isMemberContent` also tells
 * search engines that we do not vouch for it.
 */
export function Outside({
  href,
  className,
  isMemberContent = false,
  children,
}: {
  href: string;
  className?: string;
  isMemberContent?: boolean;
  children: string;
}) {
  const { t } = useI18n();
  return (
    <a
      href={href}
      className={className}
      target="_blank"
      rel={isMemberContent ? 'noopener noreferrer nofollow ugc' : 'noopener noreferrer'}
    >
      {children}
      <span className="industry-sr"> {t('shell.newTab')}</span>
    </a>
  );
}
