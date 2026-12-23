import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useSession } from '../../app/session';
import { countryName } from '../../components/CountryCode';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { EditIcon } from '../../components/icons';
import { LinkedItems } from '../../components/LinkedItems';
import { LoadingState } from '../../components/LoadingState';
import { Trail } from '../../components/Trail';
import { PageHeader } from '../../components/PageHeader';
import { Section } from '../../components/Section';
import { StatusBadge } from '../../components/StatusBadge';
import { TopicList } from '../../components/TopicTag';
import { PersonLabel } from '../../components/PersonLabel';
import { useI18n } from '../../i18n/I18nProvider';
import { Channels } from '../collab/Channels';
import { FollowButton, FollowerCount } from '../follow/FollowButton';
import { ReportButton } from '../moderation/ReportButton';
import { Team } from '../collab/Team';
import { relatedPath } from '../related';
import type { MessageKey } from '../../i18n/messages';
import { FailureNotice } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import type { Cover } from '../landing/weave';
import { Applications } from './Applications';
import { SetupsOfProject } from '../setups/placements';
import './build.css';
import { Needs, OpenNeeds } from './Needs';
import { DateText, stageKey } from './present';
import { ProjectCover } from './ProjectCard';
import { CountryField, LicenseField, ProjectCoverField, StageField } from './ProjectFields';
import { projectTabs } from './routeSearch';
import { useProject, useUpdateProject, type Project, type ProjectUpdate } from './queries';
import { checkDescription, checkLicense, checkTechnologies, parseTags } from './validate';

type Visibility = components['schemas']['ProjectVisibility'];

/** The merge patch holds only what changed. Links are never part of it: they are added, not removed. */
function diffOf(
  project: Project,
  draft: {
    description: string;
    technologies: string[];
    visibility: Visibility;
    stage: Project['stage'];
    license: string;
    country: string | null;
    cover: Cover | null;
  },
): ProjectUpdate {
  const patch: ProjectUpdate = {};
  if (draft.stage !== project.stage) patch.stage = draft.stage;
  // An emptied field clears the value (null); an untouched empty one stays out of the patch.
  const license = draft.license === '' ? null : draft.license;
  if (license !== project.license_spdx) patch.license_spdx = license;
  if (draft.country !== project.country_code) patch.country_code = draft.country;
  const { cover } = project;
  if (draft.cover?.variant !== cover?.variant || draft.cover?.family !== cover?.family) {
    patch.cover = draft.cover;
  }
  if (draft.description !== project.description) patch.description = draft.description;
  if (draft.technologies.join(',') !== project.technologies.join(',')) {
    patch.technologies = draft.technologies;
  }
  if (draft.visibility !== project.visibility) patch.visibility = draft.visibility;
  return patch;
}

function EditProject({ project, onDone }: { project: Project; onDone: () => void }) {
  const { t } = useI18n();
  const update = useUpdateProject(project.id);
  const { failure, report, clear } = useFailure();
  const [serverErrors, setServerErrors] = useState<
    Partial<Record<'description' | 'technologies' | 'stage' | 'country_code', MessageKey>>
  >({});

  const forget = (field: keyof typeof serverErrors) => {
    setServerErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([name]) => name !== field)),
    );
  };

  const form = useForm({
    defaultValues: {
      description: project.description,
      technologies: project.technologies.join(', '),
      visibility: project.visibility,
      stage: project.stage,
      license: project.license_spdx ?? '',
      country: project.country_code,
      cover: project.cover ?? null,
    },
    onSubmit: async ({ value }) => {
      clear();
      setServerErrors({});
      const patch = diffOf(project, {
        description: value.description.trim(),
        technologies: parseTags(value.technologies),
        visibility: value.visibility,
        stage: value.stage,
        license: value.license.trim(),
        country: value.country,
        cover: value.cover,
      });
      if (Object.keys(patch).length === 0) {
        onDone();
        return;
      }
      try {
        await update.mutateAsync(patch);
        onDone();
      } catch (error) {
        const fields: typeof serverErrors = {};
        if (error instanceof ApiError) {
          for (const violation of error.violations) {
            const head = violationName(violation.field).split('/')[0];
            if (head === 'description') fields.description = 'build.err.description';
            if (head === 'technologies') fields.technologies = 'build.err.technologies';
            if (head === 'stage') fields.stage = 'build.err.stage';
            if (head === 'country_code') fields.country_code = 'build.err.country';
          }
        }
        if (Object.keys(fields).length > 0) setServerErrors(fields);
        else report(error);
      }
    },
  });

  return (
    <VStack gap={3}>
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <form
        method="post"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <VStack gap={3}>
          <form.Field
            name="description"
            validators={{ onSubmit: ({ value }) => checkDescription(value) }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.description;
              return (
                <TextArea
                  label={t('build.form.description')}
                  rows={4}
                  value={field.state.value}
                  htmlName={field.name}
                  onChange={field.handleChange}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Field
            name="technologies"
            validators={{ onSubmit: ({ value }) => checkTechnologies(value) }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.technologies;
              return (
                <TextInput
                  label={t('build.form.technologies')}
                  description={t('build.form.technologies.hint')}
                  value={field.state.value}
                  htmlName={field.name}
                  autoCapitalize="none"
                  hasAutoCorrect={false}
                  hasSpellCheck={false}
                  onChange={field.handleChange}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Subscribe selector={(state) => state.values.technologies}>
            {(technologies) => (
              <form.Field name="cover">
                {(field) => (
                  <ProjectCoverField
                    name={project.name}
                    technologies={parseTags(technologies)}
                    value={field.state.value}
                    onChange={field.handleChange}
                  />
                )}
              </form.Field>
            )}
          </form.Subscribe>
          <form.Field name="stage">
            {(field) => (
              <StageField
                value={field.state.value}
                error={serverErrors.stage}
                onChange={(stage) => {
                  field.handleChange(stage);
                  forget('stage');
                }}
              />
            )}
          </form.Field>
          <form.Field name="license" validators={{ onSubmit: ({ value }) => checkLicense(value) }}>
            {(field) => (
              <LicenseField
                value={field.state.value}
                error={field.state.meta.errors[0]}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          <form.Field name="country">
            {(field) => (
              <CountryField
                value={field.state.value}
                error={serverErrors.country_code}
                onChange={(country) => {
                  field.handleChange(country);
                  forget('country_code');
                }}
              />
            )}
          </form.Field>
          <form.Field name="visibility">
            {(field) => (
              <SegmentedControl
                label={t('build.form.visibility')}
                value={field.state.value}
                onChange={(value) => {
                  field.handleChange(value as Visibility);
                }}
              >
                <SegmentedControlItem value="public" label={t('build.visibility.public')} />
                <SegmentedControlItem value="private" label={t('build.visibility.private')} />
              </SegmentedControl>
            )}
          </form.Field>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <HStack gap={2}>
                <Button
                  type="submit"
                  variant="primary"
                  label={t('project.save')}
                  isLoading={isSubmitting}
                />
                <Button variant="ghost" label={t('project.cancel')} onClick={onDone} />
              </HStack>
            )}
          </form.Subscribe>
        </VStack>
      </form>
    </VStack>
  );
}

const kindKey = {
  question: 'project.kind.question',
  resource: 'project.kind.resource',
  project: 'project.kind.project',
  article: 'project.kind.article',
  series: 'project.kind.series',
} as const satisfies Record<Project['related'][number]['type'], MessageKey>;

/**
 * Linked context: each card shows its kind above the title. The title is
 * the link and covers the card, so the link's name is the title alone.
 */
function Related({ links }: { links: Project['related'] }) {
  const { t } = useI18n();
  if (links.length === 0) return null;
  return (
    <Section title={t('project.related')}>
      <LinkedItems
        items={links.map((link) => ({
          key: `${link.type}-${link.id}`,
          kind: t(kindKey[link.type]),
          title: link.title,
          href: relatedPath(link),
          lang: link.lang,
        }))}
      />
    </Section>
  );
}

/** Who answers for the project, and its dates: one quiet card beside the presentation. */
function About({ project }: { project: Project }) {
  const { t } = useI18n();
  return (
    <Section title={t('project.about')} isPanel>
      <dl className="ui-facts">
        <dt>{t('project.maintainer')}</dt>
        <dd>
          <PersonLabel person={project.owner} />
        </dd>
        <dt>{t('project.about.created')}</dt>
        <dd>
          <DateText iso={project.created_at} />
        </dd>
        <dt>{t('project.about.updated')}</dt>
        <dd>
          <DateText iso={project.updated_at} />
        </dd>
      </dl>
    </Section>
  );
}

const tabKey = {
  about: 'collab.tab.about',
  needs: 'project.needs.title',
  channels: 'collab.tab.channels',
  team: 'collab.tab.team',
} as const satisfies Record<string, MessageKey>;

/** The pages of a project, as links: each has its own address (`?tab=`). */
function ProjectTabs({ project, current }: { project: Project; current: keyof typeof tabKey }) {
  const { t } = useI18n();
  return (
    <nav className="build-tabs" aria-label={t('collab.tabs')}>
      {(['about', ...projectTabs] as const).map((tab) => (
        <Link
          key={tab}
          href={`/build/${project.id}${tab === 'about' ? '' : `?tab=${tab}`}`}
          {...(tab === current ? { 'aria-current': 'page' as const } : {})}
        >
          {t(tabKey[tab])}
          {tab === 'needs' && project.open_needs_count > 0 ? (
            <>
              {' '}
              <span className="build-tabs-count">{project.open_needs_count}</span>
            </>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

/**
 * One project: its details, needs and links. Public to read; the owner also gets the edit form and the applications
 * inbox. A 404 shows a not-found state.
 */
export function ProjectPage() {
  const { t, locale } = useI18n();
  const { projectId } = useParams({ from: '/app/build/$projectId' });
  const { tab = 'about', channel } = useSearch({ from: '/app/build/$projectId' });
  const session = useSession();
  const query = useProject(projectId);
  const [editing, setEditing] = useState(false);
  const user = session.data?.authenticated ? session.data.user : null;

  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <EmptyState
          headingLevel={1}
          title={t('project.notFound.title')}
          description={t('project.notFound.body')}
          actions={<Button label={t('project.back')} href="/build" />}
        />
      );
    }
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }

  const project = query.data;
  const isOwner = user !== null && user.id === project.owner.id;
  const viewer = isOwner ? 'owner' : user ? 'member' : session.isPending ? 'none' : 'anonymous';
  const done = () => {
    setEditing(false);
  };

  const hasRepository = project.github_url.startsWith('https://github.com/');
  const seeks = project.open_needs_count > 0;
  // What to do next: the owner goes to the channels, everybody else to what the project is looking for.
  const next = isOwner
    ? { label: t('project.channels.open'), tab: 'channels' }
    : seeks
      ? { label: t('project.jump'), tab: 'needs' }
      : null;

  return (
    <div className="ui-page build-project">
      <Trail steps={[{ label: t('build.title'), href: '/build' }]} />
      <PageHeader
        title={project.name}
        titleLang={project.lang}
        media={<ProjectCover project={project} size="page" />}
        {...(project.summary
          ? { subtitle: <span lang={project.lang}>{project.summary}</span> }
          : {})}
        meta={
          <>
            {project.visibility === 'private' ? (
              <StatusBadge kind="private" label={t('build.private')} />
            ) : null}
            <span>{t(stageKey(project.stage))}</span>
            {project.country_code ? <span>{countryName(project.country_code, locale)}</span> : null}
            {project.license_spdx ? (
              <span>{t('project.license', { name: project.license_spdx })}</span>
            ) : null}
            <FollowerCount projectId={project.id} />
          </>
        }
      >
        <div className="build-project-facts">
          {project.technologies.length > 0 ? (
            <TopicList ids={project.technologies} label={t('project.technologies')} />
          ) : null}
          <HStack gap={2} wrap="wrap">
            {viewer === 'none' || !next ? null : (
              <Button
                variant="primary"
                label={next.label}
                href={`/build/${project.id}?tab=${next.tab}`}
              />
            )}
            {isOwner && !editing ? (
              <Button
                variant="secondary"
                label={t('project.edit')}
                icon={<Icon icon={EditIcon} />}
                onClick={() => {
                  setEditing(true);
                }}
              />
            ) : null}
            {hasRepository ? (
              <Button
                variant="ghost"
                label="GitHub"
                href={project.github_url}
                target="_blank"
                rel="noopener noreferrer"
              />
            ) : null}
            {viewer === 'member' ? (
              <FollowButton target={{ kind: 'project', ref: project.id }} />
            ) : null}
            {viewer === 'member' ? (
              <ReportButton
                target={{ type: 'project', id: project.id }}
                label={t('moderation.report')}
                isTextShown
              />
            ) : null}
          </HStack>
        </div>
      </PageHeader>
      <ProjectTabs project={project} current={tab} />
      {editing ? (
        <div className="ui-panel">
          <EditProject project={project} onDone={done} />
        </div>
      ) : null}
      {tab === 'needs' && viewer !== 'none' ? (
        <>
          {isOwner ? <Applications projectId={project.id} /> : null}
          <Needs projectId={project.id} viewer={viewer} />
        </>
      ) : null}
      {tab === 'channels' ? (
        <Channels projectId={project.id} channelId={channel} isOwner={isOwner} />
      ) : null}
      {tab === 'team' ? <Team projectId={project.id} isOwner={isOwner} /> : null}
      {tab === 'about' ? (
        <div className="ui-columns">
          <div className="ui-columns-main">
            {project.description ? (
              <Section title={t('project.description')}>
                <p className="build-prose" lang={project.lang}>
                  {project.description}
                </p>
                {hasRepository ? (
                  <p className="build-prose">
                    <Link href={`${project.github_url}#readme`}>{t('project.readme')}</Link>
                  </p>
                ) : null}
              </Section>
            ) : null}
            {viewer === 'none' ? null : <OpenNeeds projectId={project.id} viewer={viewer} />}
          </div>
          <aside className="ui-columns-aside">
            <About project={project} />
            <Related links={project.related} />
            <SetupsOfProject githubUrl={project.github_url} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
