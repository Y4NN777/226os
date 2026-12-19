import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Switch } from '@astryxdesign/core/Switch';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import type { Cover } from '../landing/weave';
import type { NeedCreate, ProjectCreate } from './queries';
import {
  CountryField,
  LicenseField,
  NeedTerms,
  ProjectCoverField,
  StageField,
  type NeedLevel,
  type NeedTime,
} from './ProjectFields';
import {
  checkDescription,
  checkGithubUrl,
  checkLicense,
  checkNeedDescription,
  checkNeedTitle,
  checkTechnologies,
  parseTags,
  repositoryName,
} from './validate';

type Lang = components['schemas']['Lang'];
type Field =
  'github_url' | 'description' | 'technologies' | 'stage' | 'license_spdx' | 'country_code';
type ServerErrors = Partial<Record<Field, MessageKey>>;

const keyOfField: Record<Field, MessageKey> = {
  github_url: 'build.err.github',
  description: 'build.err.description',
  technologies: 'build.err.technologies',
  stage: 'build.err.stage',
  license_spdx: 'build.err.license',
  country_code: 'build.err.country',
};

function fieldOf(pointer: string): Field | undefined {
  const head = violationName(pointer).split('/')[0];
  return head && head in keyOfField ? (head as Field) : undefined;
}

/** Field-level outcome of a failed submit; anything else is shown as a notice. */
export function serverFieldErrors(error: unknown): ServerErrors {
  if (!(error instanceof ApiError)) return {};
  if (error.code === 'INVALID_GITHUB_URL') return { github_url: 'build.err.github.invalid' };
  // Duplicate repository: 409 STATE_CONFLICT, answered on the URL field.
  if (error.code === 'STATE_CONFLICT') return { github_url: 'build.err.github.duplicate' };
  const result: ServerErrors = {};
  for (const violation of error.violations) {
    const field = fieldOf(violation.field);
    if (field && !result[field]) result[field] = keyOfField[field];
  }
  return result;
}

function UpstreamNotice({ error }: { error: ApiError }) {
  const { t } = useI18n();
  return (
    <FocusRegion role="alert">
      <Banner
        status="warning"
        title={t('build.upstream.title')}
        description={
          error.retryAfter
            ? t('build.upstream.wait', { seconds: error.retryAfter })
            : t('build.upstream.body')
        }
        collapsible={false}
      />
    </FocusRegion>
  );
}

/**
 * The project form: the GitHub address plus the optional fields of the contract, and, when the owner is looking for
 * somebody, the first need of the project. The need takes the technologies of the project as its skills.
 */
export function ProjectForm({
  onSubmit,
  onCancel,
}: {
  onSubmit: (body: ProjectCreate, need?: NeedCreate) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, locale } = useI18n();
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [serverErrors, setServerErrors] = useState<ServerErrors>({});

  const defaults: {
    github_url: string;
    description: string;
    technologies: string;
    stage: NonNullable<ProjectCreate['stage']>;
    license: string;
    country: string | null;
    cover: Cover | null;
    lang: Lang;
    visibility: NonNullable<ProjectCreate['visibility']>;
    seek: boolean;
    needTitle: string;
    needDone: string;
    time: NeedTime;
    level: NeedLevel;
  } = {
    github_url: '',
    description: '',
    technologies: '',
    stage: 'idea',
    license: '',
    country: null,
    cover: null,
    lang: locale,
    visibility: 'public',
    seek: false,
    needTitle: '',
    needDone: '',
    time: 'lt2',
    level: 'intermediate',
  };
  const form = useForm({
    defaultValues: defaults,
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      clear();
      setServerErrors({});
      const technologies = parseTags(value.technologies);
      const description = value.description.trim();
      const license = value.license.trim();
      const title = value.needTitle.trim();
      const done = value.needDone.trim();
      const need: NeedCreate | undefined = value.seek
        ? {
            title,
            description: done ? t('build.form.done.prefix', { text: done }) : title,
            lang: value.lang,
            skills: technologies.slice(0, 10),
            time_commitment: value.time,
            level: value.level,
          }
        : undefined;
      try {
        const body: ProjectCreate = {
          github_url: value.github_url.trim(),
          lang: value.lang,
          visibility: value.visibility,
          ...(description ? { description } : {}),
          ...(technologies.length > 0 ? { technologies } : {}),
          ...(value.stage !== 'idea' ? { stage: value.stage } : {}),
          ...(license ? { license_spdx: license } : {}),
          ...(value.country ? { country_code: value.country } : {}),
          ...(value.cover ? { cover: value.cover } : {}),
        };
        await onSubmit(body, need);
      } catch (error) {
        const fields = serverFieldErrors(error);
        if (Object.keys(fields).length > 0) {
          setServerErrors(fields);
          focusFirstInvalid();
        } else {
          report(error);
        }
      }
    },
  });

  const forget = (field: Field) => {
    setServerErrors((current) => ({ ...current, [field]: undefined }));
  };

  return (
    <VStack gap={4}>
      {failure ? (
        failure.error instanceof ApiError && failure.error.code === 'UPSTREAM_UNAVAILABLE' ? (
          <UpstreamNotice key={failure.n} error={failure.error} />
        ) : (
          <FailureNotice key={failure.n} error={failure.error} />
        )
      ) : null}
      <form
        method="post"
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <VStack gap={4}>
          <form.Field
            name="github_url"
            validators={{
              onBlur: ({ value }) => checkGithubUrl(value),
              onSubmit: ({ value }) => checkGithubUrl(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.github_url;
              return (
                <TextInput
                  label={t('build.form.github')}
                  description={t('build.form.github.hint')}
                  type="url"
                  value={field.state.value}
                  htmlName={field.name}
                  autoCapitalize="none"
                  hasAutoCorrect={false}
                  hasSpellCheck={false}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    forget('github_url');
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Field
            name="description"
            validators={{ onSubmit: ({ value }) => checkDescription(value) }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.description;
              return (
                <TextArea
                  label={t('build.form.description')}
                  description={t('build.form.description.hint')}
                  isOptional
                  rows={4}
                  value={field.state.value}
                  htmlName={field.name}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    forget('description');
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Field
            name="technologies"
            validators={{
              onSubmit: ({ value, fieldApi }) =>
                checkTechnologies(value) ??
                (fieldApi.form.getFieldValue('seek') && parseTags(value).length === 0
                  ? 'build.err.seekTags'
                  : undefined),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.technologies;
              return (
                <TextInput
                  label={t('build.form.technologies')}
                  description={t('build.form.technologies.hint')}
                  isOptional
                  value={field.state.value}
                  htmlName={field.name}
                  autoCapitalize="none"
                  hasAutoCorrect={false}
                  hasSpellCheck={false}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    forget('technologies');
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Subscribe
            selector={(state) => [state.values.github_url, state.values.technologies] as const}
          >
            {([address, technologies]) => (
              <form.Field name="cover">
                {(field) => (
                  <ProjectCoverField
                    name={repositoryName(address)}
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
                  forget('stage');
                  field.handleChange(stage);
                }}
              />
            )}
          </form.Field>
          <form.Field name="license" validators={{ onSubmit: ({ value }) => checkLicense(value) }}>
            {(field) => (
              <LicenseField
                value={field.state.value}
                error={field.state.meta.errors[0] ?? serverErrors.license_spdx}
                onChange={(value) => {
                  forget('license_spdx');
                  field.handleChange(value);
                }}
              />
            )}
          </form.Field>
          <form.Field name="country">
            {(field) => (
              <CountryField
                value={field.state.value}
                error={serverErrors.country_code}
                onChange={(country) => {
                  forget('country_code');
                  field.handleChange(country);
                }}
              />
            )}
          </form.Field>
          <form.Field name="lang">
            {(field) => (
              <SegmentedControl
                label={t('build.form.lang')}
                value={field.state.value}
                onChange={(value) => {
                  field.handleChange(value as Lang);
                }}
              >
                <SegmentedControlItem value="fr" label={t('build.lang.fr')} />
                <SegmentedControlItem value="en" label={t('build.lang.en')} />
              </SegmentedControl>
            )}
          </form.Field>
          <form.Field name="visibility">
            {(field) => (
              <SegmentedControl
                label={t('build.form.visibility')}
                value={field.state.value}
                onChange={(value) => {
                  field.handleChange(value === 'private' ? 'private' : 'public');
                }}
              >
                <SegmentedControlItem value="public" label={t('build.visibility.public')} />
                <SegmentedControlItem value="private" label={t('build.visibility.private')} />
              </SegmentedControl>
            )}
          </form.Field>
          <form.Field name="seek">
            {(field) => (
              <Switch
                label={t('build.form.seek')}
                description={t('build.form.seek.hint')}
                value={field.state.value}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
          <form.Subscribe
            selector={(state) =>
              [state.values.seek, state.values.time, state.values.level] as const
            }
          >
            {([seek, time, level]) =>
              seek ? (
                <VStack gap={4}>
                  <form.Field
                    name="needTitle"
                    validators={{
                      onBlur: ({ value }) => checkNeedTitle(value),
                      onSubmit: ({ value }) => checkNeedTitle(value),
                    }}
                  >
                    {(field) => {
                      const key = field.state.meta.errors[0];
                      return (
                        <TextInput
                          label={t('build.form.need')}
                          placeholder={t('build.form.need.placeholder')}
                          value={field.state.value}
                          htmlName={field.name}
                          onBlur={field.handleBlur}
                          onChange={field.handleChange}
                          {...errorStatus(key ? t(key) : undefined)}
                        />
                      );
                    }}
                  </form.Field>
                  <form.Field
                    name="needDone"
                    validators={{
                      // With the words put before it, the text becomes the description of the need.
                      onSubmit: ({ value }) =>
                        checkNeedDescription(
                          value ? t('build.form.done.prefix', { text: value }) : '-',
                        ),
                    }}
                  >
                    {(field) => {
                      const key = field.state.meta.errors[0];
                      return (
                        <TextInput
                          label={t('build.form.done')}
                          isOptional
                          value={field.state.value}
                          htmlName={field.name}
                          onChange={field.handleChange}
                          {...errorStatus(key ? t(key) : undefined)}
                        />
                      );
                    }}
                  </form.Field>
                  <NeedTerms
                    time={time}
                    level={level}
                    onTime={(next) => {
                      form.setFieldValue('time', next);
                    }}
                    onLevel={(next) => {
                      form.setFieldValue('level', next);
                    }}
                  />
                </VStack>
              ) : null
            }
          </form.Subscribe>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <HStack gap={2}>
                <Button
                  type="submit"
                  variant="primary"
                  label={t('build.form.submit')}
                  isLoading={isSubmitting}
                />
                <Button variant="ghost" label={t('build.form.cancel')} onClick={onCancel} />
              </HStack>
            )}
          </form.Subscribe>
        </VStack>
      </form>
    </VStack>
  );
}
