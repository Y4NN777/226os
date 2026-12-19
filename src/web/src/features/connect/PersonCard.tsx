import { Link } from '@astryxdesign/core/Link';
import type { ReactNode } from 'react';
import { Avatar } from '../../components/Avatar';
import { countryName } from '../../components/CountryCode';
import { TopicList } from '../../components/TopicTag';
import { useI18n } from '../../i18n/I18nProvider';
import { languageName } from '../discover/present';
import type { ProfileSummary } from './queries';

/** How many subjects a card shows. */
const CARD_TOPICS = 3;

/** The frame both groups share (mockup `.card.mb`): initials, then the name with one line under it. */
export function CardFrame({
  name,
  title,
  line,
  children,
}: {
  /** The pseudonym, for the initials. */
  name: string;
  title: ReactNode;
  line: string;
  children?: ReactNode;
}) {
  return (
    <li className="connect-card">
      <div className="connect-card-top">
        <Avatar name={name} />
        <div>
          <h3>{title}</h3>
          <p>{line}</p>
        </div>
      </div>
      {children}
    </li>
  );
}

/**
 * A member as a card, by pseudonym only: no real name, no photo. The country and the languages are written when the
 * person shows them; the server leaves out what they hide.
 */
export function PersonCard({ person }: { person: ProfileSummary }) {
  const { t, locale } = useI18n();
  const facts = [
    person.country ? countryName(person.country, locale) : '',
    (person.languages ?? []).map((code) => languageName(code, locale)).join(', '),
  ].filter(Boolean);
  const skills = person.skills ?? [];
  return (
    <CardFrame
      name={person.username}
      title={<Link href={`/profils/${person.username}`}>{person.username}</Link>}
      line={facts.join(' · ') || t('connect.country.none')}
    >
      {skills.length > 0 ? <TopicList ids={skills.slice(0, CARD_TOPICS)} /> : null}
    </CardFrame>
  );
}
