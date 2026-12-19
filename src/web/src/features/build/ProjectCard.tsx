import { Link } from '@astryxdesign/core/Link';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { Avatar } from '../../components/Avatar';
import { countryName } from '../../components/CountryCode';
import { UsersIcon } from '../../components/icons';
import { List, ListRow } from '../../components/List';
import { Meta, MetaItem } from '../../components/Meta';
import { StatusBadge } from '../../components/StatusBadge';
import { TopicList } from '../../components/TopicTag';
import { writePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import { subjectsOf, Weave } from '../landing/weave';
import './build.css';
import { needsLabelKey } from './present';
import type { Project } from './queries';

/** How many technologies a card shows. */
const CARD_TOPICS = 3;

/**
 * The cover of a project: the cloth its owner chose, or the one woven from its name and its subjects, so nothing is loaded from another site. Same
 * name, same cloth. Decorative: the name is written once, next to it.
 */
export function ProjectCover({
  project,
  size = 'card',
}: {
  project: Pick<Project, 'name' | 'technologies' | 'cover'>;
  size?: 'card' | 'mini' | 'page';
}) {
  return (
    <span className={`build-cover build-cover-${size}`} aria-hidden="true">
      <Weave
        name={project.name}
        subjects={subjectsOf(project.technologies)}
        cover={project.cover}
      />
    </span>
  );
}

/** Green while the project is looking for people, plain text otherwise. */
export function NeedsBadge({ count }: { count: number }) {
  const { t } = useI18n();
  const label = t(needsLabelKey(count), { n: count });
  if (count === 0) return <span className="build-seeks-none">{label}</span>;
  return (
    <span className="build-seeks">
      <UsersIcon aria-hidden="true" />
      {label}
    </span>
  );
}

/** The owner, then the members the API lets this visitor see. Initials only; a screen reader hears the names. */
export function ProjectPeople({ project }: { project: Project }) {
  const { t } = useI18n();
  const team = project.team ?? [];
  const names = [project.owner, ...team].map((person) => writePerson(person, t).name);
  const more = Math.max(0, (project.team_count ?? 0) - team.length);
  return (
    <span className="build-people">
      {names.map((name, index) => (
        // The list never reorders while it is shown, and two people may share a name.
        <Avatar key={index} name={name} size="sm" />
      ))}
      {more > 0 ? <span aria-hidden="true">+{more}</span> : null}
      <VisuallyHidden>
        {t('build.card.people', { names: names.join(', ') })}
        {more > 0 ? ` ${t('build.card.morePeople', { n: more })}` : ''}
      </VisuallyHidden>
    </span>
  );
}

/** One project as a card: cover, purpose, technologies, people, country and whether it is looking for somebody. */
export function ProjectCard({ project }: { project: Project }) {
  const { t, locale } = useI18n();
  return (
    <li className="build-card">
      <ProjectCover project={project} />
      <div className="build-card-body">
        <h3 lang={project.lang}>
          <Link href={`/build/${project.id}`}>{project.name}</Link>
        </h3>
        <p lang={project.lang}>{project.summary ?? project.description}</p>
        {project.technologies.length > 0 ? (
          <TopicList ids={project.technologies.slice(0, CARD_TOPICS)} />
        ) : null}
        <div className="build-card-foot">
          <ProjectPeople project={project} />
          {project.country_code ? <span>{countryName(project.country_code, locale)}</span> : null}
          {project.visibility === 'private' ? (
            <StatusBadge kind="private" label={t('build.private')} />
          ) : null}
          <NeedsBadge count={project.open_needs_count} />
        </div>
      </div>
    </li>
  );
}

/** Projects as cards: one on a phone, two, then four on a wide screen. */
export function ProjectGrid({ label, projects }: { label: string; projects: readonly Project[] }) {
  return (
    <div className="build-grid-frame">
      <ul className="build-grid" aria-label={label}>
        {projects.map((project) => (
          <ProjectCard key={project.id} project={project} />
        ))}
      </ul>
    </div>
  );
}

/** Projects as a list: the same facts as the cards, one project per line. */
export function ProjectRows({ label, projects }: { label: string; projects: readonly Project[] }) {
  const { t, locale } = useI18n();
  return (
    <List label={label}>
      {projects.map((project) => (
        <ListRow
          key={project.id}
          title={project.name}
          href={`/build/${project.id}`}
          lang={project.lang}
          lead={<ProjectCover project={project} size="mini" />}
          excerpt={project.summary ?? project.description}
          meta={
            <Meta>
              <ProjectPeople project={project} />
              {project.country_code ? (
                <MetaItem>{countryName(project.country_code, locale)}</MetaItem>
              ) : null}
              {project.technologies.length > 0 ? (
                <TopicList ids={project.technologies.slice(0, CARD_TOPICS)} />
              ) : null}
              {project.visibility === 'private' ? (
                <StatusBadge kind="private" label={t('build.private')} />
              ) : null}
            </Meta>
          }
          aside={<NeedsBadge count={project.open_needs_count} />}
        />
      ))}
    </List>
  );
}
