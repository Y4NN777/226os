import { useNavigate } from '@tanstack/react-router';
import { useId, useState, type ReactNode } from 'react';
import { Avatar } from '../../components/Avatar';
import { countryName } from '../../components/CountryCode';
import { HammerIcon, SearchIcon, UsersIcon } from '../../components/icons';
import { List, ListRow } from '../../components/List';
import { Meta, MetaItem } from '../../components/Meta';
import { byPseudonym, personName } from '../../components/personName';
import { usePerson } from '../../components/usePerson';
import { RouterAnchor } from '../../components/RouterAnchor';
import { TopicList } from '../../components/TopicTag';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { categoryLabel } from '../discover/categories';
import { Countries, formatDate, resourceSubjects, VerificationStatusBadge } from '../home/rows';
import { signInHref } from '../solve/signIn';
import { Globe } from './Globe';
import './landing.css';
import { reveal, useReveal } from './reveal';
import {
  useLandingArticles,
  useLandingPeople,
  useLandingProjects,
  useLandingResources,
  type Project,
} from './useLandingData';
import { useLandingMotion } from './useLandingMotion';
import { subjectsOf, Weave } from './weave';

/**
 * The site search, open to visitors: a GET form to `/recherche?q=` that works without script,
 * and navigates in the app when it runs.
 */
function HeroSearch() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  return (
    <form
      role="search"
      aria-label={t('landing.search.label')}
      action="/recherche"
      method="get"
      className="lp-search"
      onSubmit={(event) => {
        event.preventDefault();
        const q = value.trim();
        void navigate({ to: '/recherche', search: q ? { q } : {} });
      }}
    >
      <label htmlFor="landing-search" className="lp-sr">
        {t('landing.search.label')}
      </label>
      <SearchIcon aria-hidden="true" />
      <input
        id="landing-search"
        type="search"
        name="q"
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        placeholder={t('landing.search.placeholder')}
        enterKeyHint="search"
        autoComplete="off"
      />
      <button type="submit" className="lp-btn lp-btn-quiet">
        {t('landing.search.submit')}
      </button>
    </form>
  );
}

function Hero() {
  const { t } = useI18n();
  const motion = useLandingMotion();
  const projects = useLandingProjects().data ?? [];
  return (
    <section ref={motion} id="accueil" className="lp-hero lp-dark" aria-labelledby="landing-title">
      <div className="lp-hero-grid">
        <div className="lp-hero-copy">
          <h1 id="landing-title">
            {t('landing.hero.a')} <span className="lp-accent">{t('landing.hero.em')}</span>
          </h1>
          <p>{t('landing.lede')}</p>
          <div className="lp-actions">
            <RouterAnchor href="/build" className="lp-btn">
              {t('landing.hero.projects')}
            </RouterAnchor>
            <RouterAnchor href={signInHref('/build')} className="lp-btn lp-btn-quiet lp-btn-line">
              {t('landing.hero.publish')}
            </RouterAnchor>
          </div>
          <HeroSearch />
        </div>
        <Globe projects={projects} />
      </div>
    </section>
  );
}

/** A titled section with the way to everything it samples. `id` is also the guided visit's target. */
function Block({
  id,
  title,
  all,
  href,
  children,
}: {
  id: string;
  title: string;
  all: string;
  href: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section id={id} className="lp-block" aria-labelledby={titleId}>
      <div className="lp-block-head">
        <h2 id={titleId}>{title}</h2>
        <RouterAnchor href={href}>{all}</RouterAnchor>
      </div>
      {children}
    </section>
  );
}

function ProjectCard({ project, index }: { project: Project; index: number }) {
  const { t, locale } = useI18n();
  const needs = project.open_needs_count;
  const { name: owner } = usePerson(byPseudonym(project.owner));
  return (
    <article className="lp-card lp-project" {...reveal(index % 4)}>
      <span className="lp-cover">
        <Weave name={project.name} subjects={subjectsOf(project.technologies)} />
      </span>
      <div className="lp-project-body">
        <h3>
          <RouterAnchor href={`/build/${project.id}`}>{project.name}</RouterAnchor>
        </h3>
        <p className="lp-clamp" lang={project.lang}>
          {project.description}
        </p>
        {project.technologies.length > 0 ? (
          <TopicList ids={project.technologies.slice(0, 3)} />
        ) : null}
        <div className="lp-project-foot">
          <Avatar name={owner} size="sm" />
          <span>{project.country_code ? countryName(project.country_code, locale) : owner}</span>
          {needs > 0 ? (
            <span className="lp-needs">
              <UsersIcon aria-hidden="true" />
              {needs === 1
                ? t('landing.projects.needs.one')
                : t('landing.projects.needs.many', { n: needs })}
            </span>
          ) : (
            <span className="lp-needs-none">{t('landing.projects.needs.none')}</span>
          )}
        </div>
      </div>
    </article>
  );
}

function Projects() {
  const { t } = useI18n();
  const projects = useLandingProjects().data ?? [];
  if (projects.length === 0) return null;
  return (
    <Block
      id="projets"
      title={t('landing.projects.title')}
      all={t('landing.projects.all')}
      href="/build"
    >
      <div className="lp-grid">
        {projects.map((project, i) => (
          <ProjectCard key={project.id} project={project} index={i} />
        ))}
      </div>
    </Block>
  );
}

function People() {
  const { t, locale } = useI18n();
  const people = useLandingPeople().data ?? [];
  const projects = useLandingProjects().data ?? [];
  if (people.length === 0) return null;
  return (
    <Block
      id="personnes"
      title={t('landing.people.title')}
      all={t('landing.people.all')}
      href="/connect"
    >
      <div className="lp-grid">
        {people.map((person, i) => {
          const owned = projects.filter((project) => project.owner.username === person.username);
          const { name } = personName(byPseudonym(person));
          return (
            <article key={person.username} className="lp-card lp-person" {...reveal(i)}>
              <div className="lp-person-head">
                <Avatar name={name} />
                <div>
                  <h3>
                    <RouterAnchor href={`/profils/${person.username}`}>{name}</RouterAnchor>
                  </h3>
                  {person.country ? <p>{countryName(person.country, locale)}</p> : null}
                </div>
              </div>
              {person.skills && person.skills.length > 0 ? (
                <TopicList ids={person.skills.slice(0, 3)} />
              ) : null}
              {owned.length > 0 ? (
                <p className="lp-person-projects">
                  <HammerIcon aria-hidden="true" />
                  {owned.map((project) => project.name).join(', ')}
                </p>
              ) : null}
            </article>
          );
        })}
      </div>
    </Block>
  );
}

function Articles() {
  const { t, locale } = useI18n();
  const articles = useLandingArticles().data ?? [];
  if (articles.length === 0) return null;
  return (
    <Block
      id="articles"
      title={t('landing.articles.title')}
      all={t('landing.articles.all')}
      href="/apprendre"
    >
      <div className="lp-grid lp-grid-three">
        {articles.map((article, i) => (
          <article key={article.id} className="lp-card lp-article" {...reveal(i)}>
            <p className="lp-article-meta">
              <span className="lp-kind" data-kind={article.type}>
                {t(`learn.kind.${article.type}`)}
              </span>
              <time dateTime={article.published_at}>
                {formatDate(article.published_at, locale)}
              </time>
            </p>
            <h3 lang={article.lang}>
              <RouterAnchor href={`/apprendre/articles/${article.id}`}>
                {article.title}
              </RouterAnchor>
            </h3>
            <p className="lp-clamp" lang={article.lang}>
              {article.summary}
            </p>
          </article>
        ))}
      </div>
    </Block>
  );
}

const promises = ['verified', 'local', 'pseudonym', 'profile'] as const;

function Why() {
  const { t } = useI18n();
  return (
    <Block id="reponses" title={t('landing.why.title')} all={t('landing.why.all')} href="/solve">
      <div className="lp-grid">
        {promises.map((id, i) => (
          <div key={id} className="lp-card lp-promise" {...reveal(i)}>
            <h3>{t(`landing.why.${id}.title` satisfies MessageKey)}</h3>
            <p>{t(`landing.why.${id}.text` satisfies MessageKey)}</p>
          </div>
        ))}
      </div>
    </Block>
  );
}

function Catalogue() {
  const { t, locale } = useI18n();
  const resources = useLandingResources().data ?? [];
  if (resources.length === 0) return null;
  return (
    <Block
      id="catalogue"
      title={t('landing.catalogue.title')}
      all={t('landing.catalogue.all')}
      href="/discover"
    >
      <div {...reveal()}>
        <List label={t('landing.catalogue.title')}>
          {resources.map((resource) => (
            <ListRow
              key={resource.id}
              title={resource.name}
              href={`/discover/${resource.id}`}
              lead={
                <span className="lp-swatch">
                  <Weave
                    name={resource.name}
                    subjects={resourceSubjects(resource)}
                    width={240}
                    height={240}
                  />
                </span>
              }
              excerpt={resource.summary}
              meta={
                <Meta>
                  <MetaItem>{categoryLabel(resource.category, t)}</MetaItem>
                  {resource.countries.length > 0 ? <Countries codes={resource.countries} /> : null}
                  <MetaItem>
                    {t('landing.catalogue.updated', {
                      date: formatDate(resource.updated_at, locale),
                    })}
                  </MetaItem>
                </Meta>
              }
              aside={<VerificationStatusBadge status={resource.verification_status} />}
            />
          ))}
        </List>
      </div>
    </Block>
  );
}

/**
 * `/` for visitors: the promise, then real projects, people, articles, what makes an answer hold
 * up, and the catalogue. Everything comes from the public API; a section without data is absent.
 */
export function LandingPage() {
  const revealRoot = useReveal();
  return (
    <div ref={revealRoot}>
      <Hero />
      <div className="lp-blocks">
        <Projects />
        <People />
        <Articles />
        <Why />
        <Catalogue />
      </div>
    </div>
  );
}
