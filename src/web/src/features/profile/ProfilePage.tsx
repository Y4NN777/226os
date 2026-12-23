import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { useParams } from '@tanstack/react-router';
import { useSession } from '../../app/session';
import { countryName } from '../../components/CountryCode';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { CheckCircleIcon, EditIcon, GitBranchIcon, LinkIcon } from '../../components/icons';
import { LoadingState } from '../../components/LoadingState';
import { Meta, MetaItem } from '../../components/Meta';
import { personName } from '../../components/personName';
import { ProfilePhoto } from '../../components/ProfilePhoto';
import { Section } from '../../components/Section';
import { TopicList } from '../../components/TopicTag';
import { Trail } from '../../components/Trail';
import { useI18n } from '../../i18n/I18nProvider';
import { FollowButton } from '../follow/FollowButton';
import { inCountry } from '../connect/place';
import { languageName } from '../discover/present';
import { USERNAME_RE } from '../identity/validation';
import { subjectsOf, Weave } from '../landing/weave';
import { Activity } from './Activity';
import { githubProfileUrl } from './github';
import { portfolioLink } from './portfolio';
import { PrivateFields } from './PrivateFields';
import { isProfileMissing, useProfile, type PublicProfile } from './queries';
import { SetupsOfMember } from '../setups/placements';
import './profile.css';

/**
 * The top of a profile: a cloth woven from the pseudonym and the skills, the initials over
 * it, the name, the presentation, then where the person is and how to reach their work. Only what the server returned
 * for this caller is drawn; a hidden field leaves no label or placeholder.
 */
function Head({
  profile,
  isOwn,
  canFollow,
}: {
  profile: PublicProfile;
  isOwn: boolean;
  canFollow: boolean;
}) {
  const { t, locale } = useI18n();
  const { name, handle } = personName(profile);
  const githubUrl = profile.github ? githubProfileUrl(profile.github) : null;
  const portfolio = portfolioLink(profile.portfolio_url);
  return (
    <div className="profile-head">
      <span className="profile-banner" aria-hidden="true">
        <Weave
          name={profile.username}
          subjects={subjectsOf(profile.skills ?? [])}
          width={1200}
          height={150}
        />
      </span>
      <div className="profile-id">
        <span className="profile-photo">
          <ProfilePhoto name={name} github={profile.github} size="xl" />
        </span>
        <div className="profile-who">
          <Heading level={1}>{name}</Heading>
          {profile.bio ? <p className="profile-bio">{profile.bio}</p> : null}
          <Meta>
            {handle ? <MetaItem>{handle}</MetaItem> : null}
            {profile.country ? <MetaItem>{countryName(profile.country, locale)}</MetaItem> : null}
            {githubUrl ? (
              <Link href={githubUrl} isExternalLink newTabLabel={t('discover.newTab')}>
                <MetaItem icon={GitBranchIcon}>{profile.github}</MetaItem>
              </Link>
            ) : null}
            {portfolio ? (
              // A member's own site: opened outside, not vouched for, and nothing is fetched from it.
              <Link
                href={portfolio.href}
                isExternalLink
                rel="noopener noreferrer nofollow ugc"
                newTabLabel={t('discover.newTab')}
              >
                <MetaItem icon={LinkIcon}>
                  {t('profile.portfolio')} · {portfolio.host}
                </MetaItem>
              </Link>
            ) : null}
            {profile.open_to_collab ? (
              <span className="profile-open">
                <MetaItem icon={CheckCircleIcon}>{t('profile.collab')}</MetaItem>
              </span>
            ) : null}
          </Meta>
        </div>
        {isOwn ? (
          <Button
            href="/parametres#profil"
            variant="primary"
            label={t('profile.edit')}
            icon={<Icon icon={EditIcon} />}
          />
        ) : null}
        {canFollow ? (
          <div>
            <FollowButton target={{ kind: 'person', ref: profile.username }} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A list written as a value starts with a capital, whatever the platform gives. */
function capitalised(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** « Repères »: the facts beside what the person does. The member also reads who sees the page, and what stays theirs. */
function Facts({ profile, isOwn }: { profile: PublicProfile; isOwn: boolean }) {
  const { t, locale } = useI18n();
  const joined = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(
    new Date(profile.joined_at),
  );
  const { skills = [], languages = [], ranking } = profile;
  return (
    <Section title={t('profile.facts')} isPanel>
      <dl className="ui-facts">
        {skills.length > 0 ? (
          <>
            <dt>{t('profile.skills')}</dt>
            <dd>
              <TopicList ids={skills} />
            </dd>
          </>
        ) : null}
        {languages.length > 0 ? (
          <>
            <dt>{t('profile.languages')}</dt>
            <dd>
              {capitalised(languages.map((code) => languageName(code, locale)).join(', '), locale)}
            </dd>
          </>
        ) : null}
        <dt>{t('profile.joined')}</dt>
        <dd>{joined}</dd>
      </dl>
      {ranking ? (
        <p className="profile-note">
          {t('profile.ranking', {
            rank: ranking.rank,
            place: inCountry(ranking.country, locale),
          })}
        </p>
      ) : null}
      {isOwn ? (
        <div className="profile-note">
          <p>{t(`profile.seenBy.${profile.profile_visibility}`)}</p>
          <p>
            {t('profile.privacy')}{' '}
            <Link href="/parametres#confidentialite">{t('profile.privacy.link')}</Link>
          </p>
          <PrivateFields />
        </div>
      ) : null}
    </Section>
  );
}

/** The page of somebody who has written nothing about themselves: the member is told where to, a visitor only so. */
function NoPresentation({ name, isOwn }: { name: string; isOwn: boolean }) {
  const { t } = useI18n();
  return isOwn ? (
    <div className="ui-panel">
      <EmptyState
        icon={EditIcon}
        title={t('profile.bio.none')}
        description={t('profile.bio.none.hint')}
        actions={
          <Button variant="primary" label={t('profile.bio.write')} href="/parametres#profil" />
        }
      />
    </div>
  ) : (
    <Text as="p" type="supporting">
      {t('profile.empty', { name })}
    </Text>
  );
}

/** `/profils/$username`: a missing, hidden or malformed profile reads the same, so nothing tells them apart. */
export function ProfilePage() {
  const { t } = useI18n();
  const { username } = useParams({ from: '/app/profils/$username' });
  const session = useSession();
  const wellFormed = USERNAME_RE.test(username);
  const query = useProfile(username, wellFormed);
  const user = session.data?.authenticated ? session.data.user : null;
  const isOwn = user !== null && user.username === username;

  if (!wellFormed || (query.isError && isProfileMissing(query.error))) {
    return (
      <div className="ui-page profile-page profile-page-state">
        <EmptyState
          headingLevel={1}
          title={t('profile.notFound.title')}
          description={t('profile.notFound.body')}
          actions={<Button label={t('profile.back')} href="/" />}
        />
      </div>
    );
  }
  if (!query.isError && !query.data) {
    return (
      <div className="ui-page profile-page profile-page-state">
        <LoadingState />
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="ui-page profile-page profile-page-state">
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  return (
    <div className="ui-page profile-page">
      <Trail steps={[{ label: t('connect.title'), href: '/connect' }]} />
      <Head profile={query.data} isOwn={isOwn} canFollow={user !== null && !isOwn} />
      <div className="ui-columns">
        <div className="ui-columns-main">
          {query.data.bio ? null : (
            <NoPresentation name={personName(query.data).name} isOwn={isOwn} />
          )}
          <SetupsOfMember username={username} isOwn={isOwn} />
          <Activity username={username} />
        </div>
        <aside className="ui-columns-aside">
          <Facts profile={query.data} isOwn={isOwn} />
        </aside>
      </div>
    </div>
  );
}
