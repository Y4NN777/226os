import { Link } from '@astryxdesign/core/Link';
import { countryName } from '../../components/CountryCode';
import { useI18n } from '../../i18n/I18nProvider';
import { githubProfileUrl } from '../profile/github';
import { CardFrame } from './PersonCard';
import { inCountry } from './place';
import type { ExternalDeveloper } from './queries';

/**
 * A public GitHub profile ranked by committers.top (ADR-0016), in the card of a member. It is not an account, so only
 * the GitHub login is written, with initials and never a photo. The login opens GitHub in a new tab, and the last line
 * says where the entry comes from.
 */
export function GithubDevCard({ dev }: { dev: ExternalDeveloper }) {
  const { t, locale } = useI18n();
  const url = githubProfileUrl(dev.login);
  return (
    <CardFrame
      name={dev.login}
      title={
        url ? (
          <Link href={url} isExternalLink newTabLabel={t('discover.newTab')}>
            {dev.login}
          </Link>
        ) : (
          dev.login
        )
      }
      line={countryName(dev.country, locale)}
    >
      <p className="connect-card-source">
        {t('connect.external.label', { rank: dev.rank, place: inCountry(dev.country, locale) })}
      </p>
    </CardFrame>
  );
}
