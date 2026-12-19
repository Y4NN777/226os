import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { ClockIcon } from '../../components/icons';
import { Meta, MetaItem } from '../../components/Meta';
import { TagField, toSlug } from '../../components/TagField';
import { topicOptions } from '../../components/tagOptions';
import { TopicList } from '../../components/TopicTag';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { FailureNotice, FocusRegion } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import { signInHref } from '../solve/signIn';
import { Section } from '../../components/Section';
import { StatusBadge, type StatusKind } from '../../components/StatusBadge';
import {
  useCreateApplication,
  useCreateNeed,
  useDecideApplication,
  useNeeds,
  useSetNeedStatus,
  type Need,
} from './queries';
import { levelKey, timeKey } from './present';
import { NeedTerms, type NeedLevel, type NeedTime } from './ProjectFields';
import {
  checkApplicationMessage,
  checkNeedDescription,
  checkNeedSkills,
  checkNeedTitle,
  parseTags,
} from './validate';

type Lang = components['schemas']['Lang'];

const statusKey = {
  open: 'project.need.status.open',
  filled: 'project.need.status.filled',
  closed: 'project.need.status.closed',
} as const satisfies Record<Need['status'], MessageKey>;

const statusKind: Record<Need['status'], StatusKind> = {
  open: 'open',
  filled: 'accepted',
  closed: 'closed',
};

const settledKey = {
  accepted: 'project.apply.accepted',
  declined: 'project.apply.declined',
  withdrawn: 'project.apply.withdrawn',
} as const satisfies Record<Exclude<Sent['status'], 'pending'>, MessageKey>;

/** A refusal the page can explain precisely, shown as one focused notice. */
function MessageNotice({ message }: { message: string }) {
  return (
    <FocusRegion role="alert">
      <Banner status="error" title={message} collapsible={false} />
    </FocusRegion>
  );
}

/** What this visitor did on a need: the application's id (null when unknown) and its status. */
type Sent = { id: string | null; status: components['schemas']['ApplicationStatus'] };

/**
 * The server's `viewer_application` is the source of truth after a reload. What the visitor does in
 * this session is kept in the query cache, not in component state, so leaving the project page and
 * coming back keeps it even before the needs are refetched; it wins over the server value until the
 * page is reloaded. Sign-out clears the cache (app/session.ts), so it never leaks to another account.
 */
function useSent(need: Need) {
  const queryClient = useQueryClient();
  const key = ['applications', 'sent', need.id] as const;
  const { data } = useQuery<Sent | null>({
    queryKey: key,
    queryFn: () => null,
    staleTime: Infinity,
    gcTime: Infinity,
    enabled: false,
    initialData: null,
  });
  return [
    data ?? need.viewer_application,
    (next: Sent) => {
      queryClient.setQueryData(key, next);
    },
  ] as const;
}

function ApplyForm({ need, projectId }: { need: Need; projectId: string }) {
  const { t } = useI18n();
  const create = useCreateApplication(need.id);
  const decide = useDecideApplication(projectId);
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [serverInvalid, setServerInvalid] = useState(false);
  const [sent, setSent] = useSent(need);

  const form = useForm({
    defaultValues: { message: '' },
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      clear();
      setServerInvalid(false);
      try {
        const created = await create.mutateAsync(value.message.trim());
        setSent({ id: created.id, status: 'pending' });
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.violations.some((v) => violationName(v.field) === 'message')
        ) {
          setServerInvalid(true);
          focusFirstInvalid();
        } else {
          report(error);
        }
      }
    },
  });

  if (sent && sent.status !== 'pending')
    return (
      <Text as="p" role="status">
        {t(settledKey[sent.status])}
      </Text>
    );
  if (sent) {
    return (
      <VStack gap={2} hAlign="start">
        <Text as="p" role="status">
          {t('project.apply.sent')}
        </Text>
        {sent.id !== null ? (
          <Button
            variant="ghost"
            label={t('project.apply.withdraw')}
            isLoading={decide.isPending}
            onClick={() => {
              decide.mutate(
                { id: sent.id ?? '', status: 'withdrawn' },
                {
                  onSuccess: () => {
                    setSent({ id: sent.id, status: 'withdrawn' });
                  },
                },
              );
            }}
          />
        ) : null}
        {decide.isError ? (
          decide.error instanceof ApiError && decide.error.code === 'STATE_CONFLICT' ? (
            <MessageNotice message={t('project.err.decided')} />
          ) : (
            <ErrorState error={decide.error} />
          )
        ) : null}
      </VStack>
    );
  }

  const failureNotice = (error: unknown) => {
    if (error instanceof ApiError && error.code === 'DUPLICATE_APPLICATION') {
      return <MessageNotice message={t('project.err.duplicate')} />;
    }
    if (error instanceof ApiError && error.code === 'STATE_CONFLICT') {
      return <MessageNotice message={t('project.err.closed')} />;
    }
    return <FailureNotice error={error} />;
  };

  return (
    <VStack gap={3}>
      {failure ? failureNotice(failure.error) : null}
      <form
        method="post"
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <VStack gap={3} hAlign="start">
          <form.Field
            name="message"
            validators={{
              onBlur: ({ value }) => checkApplicationMessage(value),
              onSubmit: ({ value }) => checkApplicationMessage(value),
            }}
          >
            {(field) => {
              const key =
                field.state.meta.errors[0] ?? (serverInvalid ? 'project.err.message' : undefined);
              return (
                <TextArea
                  label={t('project.apply.field')}
                  description={t('project.apply.hint')}
                  rows={5}
                  value={field.state.value}
                  htmlName={field.name}
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    setServerInvalid(false);
                    field.handleChange(value);
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                variant="primary"
                label={t('project.apply.submit')}
                isLoading={isSubmitting}
              />
            )}
          </form.Subscribe>
        </VStack>
      </form>
    </VStack>
  );
}

/** The owner's one action on a need: somebody was found, or the need opens again. */
function NeedState({ need, projectId }: { need: Need; projectId: string }) {
  const { t } = useI18n();
  const change = useSetNeedStatus(projectId);
  const open = need.status === 'open';
  return (
    <>
      <Button
        variant="secondary"
        label={t(open ? 'project.need.found' : 'project.need.reopen')}
        isLoading={change.isPending}
        onClick={() => {
          change.mutate({ needId: need.id, status: open ? 'filled' : 'open' });
        }}
      />
      {/* Always there, so the change is announced; the text follows the state the server confirmed. */}
      <span role="status" className="build-need-done">
        {change.isSuccess
          ? t(
              change.data.status === 'open'
                ? 'project.need.reopened.done'
                : 'project.need.filled.done',
            )
          : null}
      </span>
      {change.isError ? <ErrorState error={change.error} /> : null}
    </>
  );
}

function NeedItem({
  need,
  projectId,
  viewer,
}: {
  need: Need;
  projectId: string;
  viewer: 'owner' | 'member' | 'anonymous';
}) {
  const { t } = useI18n();
  const [applying, setApplying] = useState(false);
  const [sent] = useSent(need);
  const open = need.status === 'open';
  const answering = open && viewer === 'member' && (applying || sent !== null);
  return (
    <li className={open ? 'build-need' : 'build-need is-settled'}>
      <div className="build-need-main">
        <h3 lang={need.lang}>{need.title}</h3>
        {need.description !== need.title ? (
          <p className="build-need-body" lang={need.lang}>
            {need.description}
          </p>
        ) : null}
        <Meta>
          {open ? null : (
            <StatusBadge kind={statusKind[need.status]} label={t(statusKey[need.status])} />
          )}
          {need.time_commitment ? (
            <MetaItem icon={ClockIcon}>{t(timeKey(need.time_commitment))}</MetaItem>
          ) : null}
          {need.level ? <MetaItem>{t(levelKey(need.level))}</MetaItem> : null}
          {need.skills.length > 0 ? <TopicList ids={need.skills} /> : null}
        </Meta>
      </div>
      {viewer === 'owner' ? (
        <div className="build-need-act">
          <NeedState need={need} projectId={projectId} />
        </div>
      ) : open && viewer === 'member' && !answering ? (
        <div className="build-need-act">
          <Button
            variant="secondary"
            label={t('project.apply')}
            onClick={() => {
              setApplying(true);
            }}
          />
        </div>
      ) : null}
      {answering ? (
        <div className="build-need-form">
          <ApplyForm need={need} projectId={projectId} />
        </div>
      ) : null}
    </li>
  );
}

/** One line for an anonymous visitor, above the needs: reading is open, applying needs an account. */
function SignInHint({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  return (
    <p className="build-signin-hint">
      <Icon icon="info" color="secondary" />
      <span>{t('project.signin.hint')}</span>
      <Link href={signInHref(`/build/${projectId}`)}>{t('project.apply.signIn')}</Link>
    </p>
  );
}

type NeedField = 'title' | 'description' | 'skills';
const needKeys: Record<NeedField, MessageKey> = {
  title: 'project.err.needTitle',
  description: 'project.err.needDescription',
  skills: 'project.err.needSkills',
};

function NeedForm({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t, locale } = useI18n();
  const create = useCreateNeed();
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [serverErrors, setServerErrors] = useState<Partial<Record<NeedField, MessageKey>>>({});

  const defaults: {
    title: string;
    description: string;
    skills: string;
    lang: Lang;
    time: NeedTime;
    level: NeedLevel;
  } = {
    title: '',
    description: '',
    skills: '',
    lang: locale,
    time: 'lt2',
    level: 'intermediate',
  };
  const form = useForm({
    defaultValues: defaults,
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      clear();
      setServerErrors({});
      try {
        await create.mutateAsync({
          projectId,
          body: {
            title: value.title.trim(),
            description: value.description.trim(),
            lang: value.lang,
            skills: parseTags(value.skills),
            time_commitment: value.time,
            level: value.level,
          },
        });
        onClose();
      } catch (error) {
        const fields: Partial<Record<NeedField, MessageKey>> = {};
        if (error instanceof ApiError) {
          for (const violation of error.violations) {
            const head = violationName(violation.field).split('/')[0];
            if (head === 'title' || head === 'description' || head === 'skills') {
              fields[head] ??= needKeys[head];
            }
          }
        }
        if (Object.keys(fields).length > 0) {
          setServerErrors(fields);
          focusFirstInvalid();
        } else {
          report(error);
        }
      }
    },
  });

  const forget = (field: NeedField) => {
    setServerErrors((current) => ({ ...current, [field]: undefined }));
  };

  return (
    <VStack gap={3}>
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <form
        method="post"
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <VStack gap={3}>
          <form.Field
            name="title"
            validators={{
              onBlur: ({ value }) => checkNeedTitle(value),
              onSubmit: ({ value }) => checkNeedTitle(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.title;
              return (
                <TextInput
                  label={t('project.need.title')}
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
          <form.Field
            name="description"
            validators={{
              onBlur: ({ value }) => checkNeedDescription(value),
              onSubmit: ({ value }) => checkNeedDescription(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.description;
              return (
                <TextArea
                  label={t('project.need.description')}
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
            name="skills"
            validators={{
              onBlur: ({ value }) => checkNeedSkills(value),
              onSubmit: ({ value }) => checkNeedSkills(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0] ?? serverErrors.skills;
              return (
                <TagField
                  label={t('project.need.skills')}
                  description={t('project.need.skills.hint')}
                  options={topicOptions(locale)}
                  normalize={toSlug}
                  max={10}
                  value={parseTags(field.state.value)}
                  onBlur={field.handleBlur}
                  onChange={(next) => {
                    forget('skills');
                    field.handleChange(next.join(', '));
                  }}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Subscribe selector={(state) => [state.values.time, state.values.level] as const}>
            {([time, level]) => (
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
            )}
          </form.Subscribe>
          <form.Field name="lang">
            {(field) => (
              <SegmentedControl
                label={t('project.need.lang')}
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
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <HStack gap={2}>
                <Button
                  type="submit"
                  variant="primary"
                  label={t('project.need.submit')}
                  isLoading={isSubmitting}
                />
                <Button variant="ghost" label={t('project.cancel')} onClick={onClose} />
              </HStack>
            )}
          </form.Subscribe>
        </VStack>
      </form>
    </VStack>
  );
}

/** How many open needs the presentation of a project shows before it links to the others. */
const SUMMARY = 4;

/** The first open needs, on the presentation of a project. Nothing at all when it is not looking for anybody. */
export function OpenNeeds({
  projectId,
  viewer,
}: {
  projectId: string;
  viewer: 'owner' | 'member' | 'anonymous';
}) {
  const { t } = useI18n();
  const needs = useNeeds(projectId);
  const open = (needs.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (need) => need.status === 'open',
  );
  if (open.length === 0) return null;
  return (
    <Section
      id="besoins"
      title={t('project.seeks.title')}
      titleId="project-needs-heading"
      actions={<Link href={`/build/${projectId}?tab=needs`}>{t('project.seeks.all')}</Link>}
    >
      {viewer === 'anonymous' ? <SignInHint projectId={projectId} /> : null}
      <ul className="build-needs">
        {open.slice(0, SUMMARY).map((need) => (
          <NeedItem key={need.id} need={need} projectId={projectId} viewer={viewer} />
        ))}
      </ul>
    </Section>
  );
}

/**
 * The contribution needs of a project. Everyone reads them; a member can apply with a message, the owner can add
 * needs, and an anonymous visitor is told an account is needed. The viewer role only decides what is shown: the
 * server enforces who may write.
 */
export function Needs({
  projectId,
  viewer,
}: {
  projectId: string;
  viewer: 'owner' | 'member' | 'anonymous';
}) {
  const { t } = useI18n();
  const needs = useNeeds(projectId);
  const [adding, setAdding] = useState(false);
  const loaded = needs.data?.pages.flatMap((page) => page.items) ?? [];
  const isOpen = (need: Need) => need.status === 'open';
  // Open needs first, then the settled ones, each in the order of the server.
  const items = [...loaded.filter(isOpen), ...loaded.filter((need) => !isOpen(need))];
  const anyOpen = loaded.some(isOpen);
  return (
    <Section
      id="besoins"
      title={t('project.needs.title')}
      titleId="project-needs-heading"
      actions={
        viewer === 'owner' && !adding ? (
          <Button
            variant="secondary"
            label={t('project.need.add')}
            onClick={() => {
              setAdding(true);
            }}
          />
        ) : undefined
      }
    >
      {viewer === 'owner' && adding ? (
        <div className="ui-panel">
          <NeedForm
            projectId={projectId}
            onClose={() => {
              setAdding(false);
            }}
          />
        </div>
      ) : null}
      {viewer === 'anonymous' && anyOpen ? <SignInHint projectId={projectId} /> : null}
      {needs.isPending ? <LoadingState /> : null}
      {needs.isError && !needs.data ? (
        <ErrorState error={needs.error} onRetry={() => void needs.refetch()} />
      ) : null}
      {needs.data && items.length === 0 ? (
        <Text as="p" color="secondary">
          {t('project.needs.none')}
        </Text>
      ) : null}
      {items.length > 0 ? (
        <ul className="build-needs">
          {items.map((need) => (
            <NeedItem key={need.id} need={need} projectId={projectId} viewer={viewer} />
          ))}
        </ul>
      ) : null}
      {viewer !== 'owner' && anyOpen ? (
        <Text as="p" type="supporting">
          {t('project.needs.channel')}
        </Text>
      ) : null}
      {needs.hasNextPage ? (
        <HStack hAlign="center">
          <Button
            label={t('build.more')}
            isLoading={needs.isFetchingNextPage}
            onClick={() => void needs.fetchNextPage()}
          />
        </HStack>
      ) : null}
    </Section>
  );
}
