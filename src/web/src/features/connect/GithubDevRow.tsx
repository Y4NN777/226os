import { Link } from '@astryxdesign/core/Link';
import { Avatar } from '../../components/Avatar';
import { useI18n } from '../../i18n/I18nProvider';
import { githubProfileUrl } from '../profile/github';
import { inCountry } from './place';
import type { ExternalDeveloper } from './queries';

/**
 * A public GitHub developer ranked by committers.top (ADR-0016), in the row layout of `PersonRow`. It is
 * not an account, so only the GitHub login is written, never the imported name, and the avatar is the
 * initials, never a photo. The login opens GitHub in a new tab, the label says where the entry comes from, and a
 * link invites the person to join.
 */
export function GithubDevRow({ dev }: { dev: ExternalDeveloper }) {
  const { t, locale } = useI18n();
  const url = githubProfileUrl(dev.login);
  return (
    <li className="ui-row has-lead">
      <div className="ui-row-lead">
        <Avatar name={dev.login} />
      </div>
      <div className="ui-row-main">
        <h3 className="ui-row-title">
          {url ? (
            <Link href={url} isExternalLink newTabLabel={t('discover.newTab')}>
              {dev.login}
            </Link>
          ) : (
            dev.login
          )}
        </h3>
        <p className="ui-row-subtitle">
          {t('connect.external.label', { rank: dev.rank, place: inCountry(dev.country, locale) })}
        </p>
        <p className="ui-row-subtitle">
          <Link href="/inscription">{t('connect.external.join')}</Link>
        </p>
      </div>
    </li>
  );
}
