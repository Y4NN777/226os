import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Link } from '@astryxdesign/core/Link';
import { EmptyState } from '../../components/EmptyState';
import { NetworkIcon } from '../../components/icons';
import { List } from '../../components/List';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { useSetups } from './api';
import { repositoryOf } from './github';
import { SetupRow } from './SetupRow';
import './setups.css';

const WRITE = '/connect/partager';
/** How many setups Connect and a project show. */
const FEW = 3;

/**
 * « Façon de travailler » of a profile. Somebody else without a setup has no section at all; the member themself is
 * asked how they work. A failure hides the section too: the rest of the profile matters more.
 */
export function SetupsOfMember({ username, isOwn }: { username: string; isOwn: boolean }) {
  const { t } = useI18n();
  const list = useSetups({ author: username });
  const setups = list.data?.pages.flatMap((page) => page.items) ?? [];
  if (!list.data || (setups.length === 0 && !isOwn)) return null;
  return (
    <Section
      title={t('setups.profile.title')}
      id="facon"
      actions={
        isOwn && setups.length > 0 ? <Link href={WRITE}>{t('setups.profile.add')}</Link> : undefined
      }
    >
      {setups.length > 0 ? (
        <List label={t('setups.profile.title')}>
          {setups.map((setup) => (
            <SetupRow key={setup.id} setup={setup} />
          ))}
        </List>
      ) : (
        <EmptyState
          icon={NetworkIcon}
          headingLevel={3}
          title={t('setups.profile.empty')}
          description={t('setups.profile.empty.body')}
          actions={
            <Button variant="primary" label={t('setups.profile.empty.action')} href={WRITE} />
          }
        />
      )}
      {list.hasNextPage ? (
        <div>
          <Button
            label={t('setups.more')}
            isLoading={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          />
        </div>
      ) : null}
    </Section>
  );
}

/**
 * « Comment ils travaillent », at the top of Connect: the three latest setups and a link to show one's own. Without any,
 * or when they cannot be read, only the link stays. `next` titles what follows, which needs a name only then.
 */
export function LatestSetups({ next }: { next: string }) {
  const { t } = useI18n();
  const list = useSetups({ limit: FEW });
  const setups = (list.data?.pages[0]?.items ?? []).slice(0, FEW);
  if (list.isPending) return null;
  if (setups.length === 0) {
    return (
      <p className="setups-invite">
        <Link href={WRITE}>{t('setups.latest.invite')}</Link>
      </p>
    );
  }
  return (
    <>
      <Section
        title={t('setups.latest.title')}
        actions={<Link href={WRITE}>{t('setups.latest.mine')}</Link>}
      >
        <List label={t('setups.latest.title')}>
          {setups.map((setup) => (
            <SetupRow key={setup.id} setup={setup} />
          ))}
        </List>
      </Section>
      <Heading level={2} className="setups-next">
        {next}
      </Heading>
    </>
  );
}

/** « Comment on y travaille », beside a project: the setups that name its repository, nothing when there is none. */
export function SetupsOfProject({ githubUrl }: { githubUrl: string }) {
  const repository = repositoryOf(githubUrl)?.name;
  return repository ? <OfRepository repository={repository} /> : null;
}

function OfRepository({ repository }: { repository: string }) {
  const { t } = useI18n();
  const list = useSetups({ repository, limit: FEW });
  const setups = list.data?.pages[0]?.items ?? [];
  if (setups.length === 0) return null;
  return (
    <Section title={t('setups.project.title')} isPanel>
      <ul className="setups-links">
        {setups.map((setup) => (
          <li key={setup.id}>
            <Link href={`/connect/facons/${setup.id}`}>{setup.title}</Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
