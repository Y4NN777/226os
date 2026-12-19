import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useMemo, useState, type ReactNode } from 'react';
import { ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { MarkdownField } from '../../components/MarkdownField';
import { TagField, toSlug } from '../../components/TagField';
import { topicOptions } from '../../components/tagOptions';
import { SuggestedTags } from './SuggestedTags';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { FailureNotice } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import { checkBody, checkTags, checkTitle, MAX_TAGS, parseTags, type LinkType } from './validate';

type Lang = components['schemas']['Lang'];
type LinkRef = components['schemas']['QuestionLinkRef'];

/** What the form hands to the page: ready for createQuestion (or the diff for updateQuestion). */
export interface QuestionDraft {
  title: string;
  body_md: string;
  lang: Lang;
  tags: string[];
  links: LinkRef[];
}

/** The saved values an edit starts from, and the baseline that decides whether Save is enabled. */
export interface QuestionInitial {
  title: string;
  body: string;
  tags: string[];
  lang: Lang;
}

type Field = 'title' | 'body' | 'tags' | 'link';
type ServerErrors = Partial<Record<Field, MessageKey>>;

const keyOfField: Record<Field, MessageKey> = {
  title: 'solve.err.title',
  body: 'solve.err.body',
  tags: 'solve.err.tags',
  link: 'solve.err.link',
};

/** "/tags/0" is the tags field; any violation reads as that field's message. */
function fieldOfViolation(pointer: string): Field | undefined {
  const [head] = violationName(pointer).split('/');
  switch (head) {
    case 'title':
      return 'title';
    case 'body_md':
      return 'body';
    case 'tags':
      return 'tags';
    case 'links':
      return 'link';
    default:
      return undefined;
  }
}

function serverFieldErrors(error: ApiError): ServerErrors {
  const result: ServerErrors = {};
  for (const violation of error.violations) {
    const field = fieldOfViolation(violation.field);
    // A tag a moderator has hidden since the question was written comes back as invalid_value.
    const key =
      field === 'tags' && violation.code === 'invalid_value'
        ? 'solve.err.tags.unavailable'
        : field && keyOfField[field];
    if (field && key && !result[field]) result[field] = key;
  }
  return result;
}

/** A link being added to a new question: the kind and UUID of the content it is about. */
export interface LinkDraft {
  type: LinkType;
  id: string;
}

/**
 * The question form, for asking (with links) and for editing (title,
 * body and tags). The page owns the API call; the form owns validation, the 422 field mapping
 * and the failure notice. `failureNotice` lets a page answer a specific failure (412).
 */
export function QuestionForm({
  mode,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  failureNotice,
  initialLink,
  isUnchanged,
  solutions,
}: {
  mode: 'create' | 'edit';
  initial: QuestionInitial;
  submitLabel: string;
  onSubmit: (draft: QuestionDraft) => Promise<void>;
  onCancel: () => void;
  failureNotice?: (error: unknown) => ReactNode;
  /** A link pre-filled by the page that sent the visitor here (E4); shown as a removable chip. */
  initialLink?: LinkDraft | undefined;
  /** When it says the draft equals the saved question, Save stays disabled (edit only). */
  isUnchanged?: (draft: Pick<QuestionDraft, 'title' | 'body_md' | 'tags'>) => boolean;
  /** Rendered under the title with the current draft: what may already solve the problem. */
  solutions?: (draft: { title: string; body: string }) => ReactNode;
}) {
  const { t, locale } = useI18n();
  const subjects = useMemo(() => topicOptions(locale), [locale]);
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [serverErrors, setServerErrors] = useState<ServerErrors>({});
  const [links, setLinks] = useState<LinkDraft[]>(initialLink ? [initialLink] : []);

  const form = useForm({
    defaultValues: {
      title: initial.title,
      body: initial.body,
      tags: initial.tags.join(', '),
      lang: initial.lang,
    },
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      clear();
      setServerErrors({});
      try {
        await onSubmit({
          title: value.title.trim(),
          body_md: value.body.trim(),
          lang: value.lang,
          tags: parseTags(value.tags),
          links,
        });
      } catch (error) {
        const fields = error instanceof ApiError ? serverFieldErrors(error) : {};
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

  const notice = failure ? (failureNotice?.(failure.error) ?? null) : null;

  const content = (
    <VStack gap={4}>
      {failure ? (notice ?? <FailureNotice key={failure.n} error={failure.error} />) : null}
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
            name="title"
            validators={{
              onBlur: ({ value }) => checkTitle(value),
              onSubmit: ({ value }) => checkTitle(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.title;
              return (
                <TextInput
                  label={t('solve.form.title')}
                  {...(mode === 'create' ? { placeholder: t('solve.form.title.placeholder') } : {})}
                  value={field.state.value}
                  htmlName={field.name}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    forget('title');
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          {solutions ? (
            <>
              <form.Subscribe
                selector={(state) => ({ title: state.values.title, body: state.values.body })}
              >
                {(draft) => solutions(draft)}
              </form.Subscribe>
              <div className="solve-stuck">
                <Heading level={2}>{t('solve.ask.stuck')}</Heading>
                <Text as="p" type="supporting">
                  {t('solve.ask.stuck.hint')}
                </Text>
              </div>
            </>
          ) : null}
          <form.Field
            name="body"
            validators={{
              onBlur: ({ value }) => checkBody(value),
              onSubmit: ({ value }) => checkBody(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.body;
              return (
                <MarkdownField
                  label={t('solve.form.body')}
                  description={t('solve.form.body.hint')}
                  rows={8}
                  value={field.state.value}
                  htmlName={field.name}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    forget('body');
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Field
            name="tags"
            validators={{
              onBlur: ({ value }) => checkTags(value),
              onSubmit: ({ value }) => checkTags(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.tags;
              return (
                <>
                  <TagField
                    label={t('solve.form.tags')}
                    description={t('solve.form.tags.hint')}
                    options={subjects}
                    normalize={toSlug}
                    max={MAX_TAGS}
                    value={parseTags(field.state.value)}
                    onBlur={field.handleBlur}
                    onChange={(next) => {
                      forget('tags');
                      field.handleChange(next.join(', '));
                    }}
                    {...errorStatus(key ? t(key) : undefined)}
                  />
                  <form.Subscribe
                    selector={(state) => `${state.values.title}\n${state.values.body}`}
                  >
                    {(text) => (
                      <SuggestedTags
                        text={text}
                        chosen={parseTags(field.state.value)}
                        onAdd={(tag) => {
                          forget('tags');
                          field.handleChange([...parseTags(field.state.value), tag].join(', '));
                        }}
                      />
                    )}
                  </form.Subscribe>
                </>
              );
            }}
          </form.Field>
          {mode === 'create' ? (
            <>
              <form.Field name="lang">
                {(field) => (
                  <SegmentedControl
                    label={t('solve.form.lang')}
                    value={field.state.value}
                    onChange={(value) => {
                      field.handleChange(value as Lang);
                    }}
                  >
                    <SegmentedControlItem value="fr" label={t('solve.lang.fr')} />
                    <SegmentedControlItem value="en" label={t('solve.lang.en')} />
                  </SegmentedControl>
                )}
              </form.Field>
              {links.length > 0 ? (
                <VStack gap={1}>
                  <Text type="label" color="secondary">
                    {t('solve.form.links.label')}
                  </Text>
                  <HStack gap={1} wrap="wrap">
                    {links.map((link) => (
                      <HStack key={link.id} gap={0.5} vAlign="center">
                        <Badge variant="neutral" label={t(`solve.link.${link.type}`)} />
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={t('solve.form.links.remove', {
                            name: t(`solve.link.${link.type}`),
                          })}
                          icon={<Icon icon="close" />}
                          onClick={() => {
                            setLinks((current) => current.filter((item) => item.id !== link.id));
                          }}
                        />
                      </HStack>
                    ))}
                  </HStack>
                  {serverErrors.link ? <Text type="supporting">{t('solve.err.link')}</Text> : null}
                </VStack>
              ) : null}
            </>
          ) : null}
          <form.Subscribe
            selector={(state) => ({ submitting: state.isSubmitting, values: state.values })}
          >
            {({ submitting: isSubmitting, values }) => (
              <HStack gap={2}>
                <Button
                  type="submit"
                  variant="primary"
                  label={submitLabel}
                  isLoading={isSubmitting}
                  isDisabled={
                    isUnchanged?.({
                      title: values.title.trim(),
                      body_md: values.body.trim(),
                      tags: parseTags(values.tags),
                    }) ?? false
                  }
                />
                <Button variant="ghost" label={t('solve.form.cancel')} onClick={onCancel} />
              </HStack>
            )}
          </form.Subscribe>
        </VStack>
      </form>
    </VStack>
  );

  return <div className="ui-panel solve-card">{content}</div>;
}
