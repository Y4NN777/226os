import { Button } from '@astryxdesign/core/Button';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { sessionQueryKey, type SessionState } from '../../app/session';
import { Avatar } from '../../components/Avatar';
import { ErrorState } from '../../components/ErrorState';
import { personName } from '../../components/personName';
import { useI18n } from '../../i18n/I18nProvider';
import { violationsByName } from '../identity/violations';
import {
  DISPLAY_NAME_MAX_LENGTH,
  displayNameViolation,
  validateDisplayName,
  type DisplayNameError,
} from './useDisplayName';
import { meQueryKey } from './useMe';

/** Known by the pseudonym only, or by a chosen name beside it. */
type Seen = 'pseudonym' | 'name';

/** How a byline will read, updated as the member types. */
function BylinePreview({ displayName, username }: { displayName: string; username: string }) {
  const { t } = useI18n();
  const { name, handle } = personName({ display_name: displayName, username });
  return (
    <div role="group" aria-label={t('settings.seen.preview')} className="settings-byline">
      <Avatar name={name} />
      <span>
        <b>{name}</b>
        {handle ? <small>{handle}</small> : null}
      </span>
    </div>
  );
}

type Me = components['schemas']['Me'];

/**
 * « Comment on vous voit »: the pseudonym alone, or a name and the pseudonym. Both are the display
 * name of the account (PATCH /me/profile): choosing the pseudonym writes the username in it, and the
 * server joins it when it reads, so what was published before follows. On success the `me` and
 * session caches take the server's answer, so the header shows it without a reload.
 */
export function DisplayNameForm({
  profile: { display_name: initialName, username },
}: {
  profile: components['schemas']['MyProfile'];
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const isPseudonym = personName({ display_name: initialName, username }).handle === null;
  const [seen, setSeen] = useState<Seen>(isPseudonym ? 'pseudonym' : 'name');
  const [serverError, setServerError] = useState<DisplayNameError | null>(null);

  const save = useMutation({
    mutationFn: (displayName: string) =>
      api.call(() => api.client.PATCH('/me/profile', { body: { display_name: displayName } })),
    onSuccess: (profile) => {
      queryClient.setQueryData<Me>(meQueryKey, (old) =>
        old
          ? {
              ...old,
              account: { ...old.account, display_name: profile.display_name },
              profile,
            }
          : old,
      );
      queryClient.setQueryData<SessionState>(sessionQueryKey, (old) =>
        old?.user ? { ...old, user: { ...old.user, display_name: profile.display_name } } : old,
      );
    },
    onError: (error) => {
      const code = error instanceof ApiError ? violationsByName(error).get('display_name') : null;
      setServerError((code && displayNameViolation(code)) || null);
    },
  });

  const form = useForm({
    defaultValues: { displayName: isPseudonym ? '' : initialName },
    onSubmit: async ({ value }) => {
      if (save.isPending) return;
      setServerError(null);
      const name = seen === 'pseudonym' ? username : value.displayName.trim();
      await save.mutateAsync(name).catch(() => undefined);
    },
  });

  const reset = () => {
    setServerError(null);
    save.reset();
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        reset();
        void form.handleSubmit();
      }}
    >
      <VStack gap={3} hAlign="start">
        <RadioList
          label={t('settings.seen.label')}
          description={t('settings.seen.hint')}
          value={seen}
          onChange={(next) => {
            reset();
            setSeen(next === 'pseudonym' ? 'pseudonym' : 'name');
          }}
        >
          <RadioListItem value="pseudonym" label={t('settings.seen.pseudonym')} />
          <RadioListItem value="name" label={t('settings.seen.name')} />
        </RadioList>
        {seen === 'name' ? (
          <form.Field
            name="displayName"
            validators={{
              onBlur: ({ value }) => validateDisplayName(value),
              onSubmit: ({ value }) => validateDisplayName(value),
            }}
          >
            {(field) => {
              const errorKey = field.state.meta.errors[0] ?? serverError;
              return (
                <TextInput
                  label={t('form.name.label')}
                  description={t('form.name.description')}
                  value={field.state.value}
                  htmlName={field.name}
                  autoComplete="nickname"
                  onBlur={field.handleBlur}
                  onChange={(value) => {
                    reset();
                    field.handleChange(value);
                  }}
                  {...(errorKey
                    ? {
                        status: {
                          type: 'error' as const,
                          message: t(errorKey, { max: DISPLAY_NAME_MAX_LENGTH }),
                        },
                      }
                    : {})}
                />
              );
            }}
          </form.Field>
        ) : null}
        <form.Subscribe selector={(state) => state.values.displayName}>
          {(displayName) => (
            <BylinePreview
              displayName={seen === 'pseudonym' ? username : displayName}
              username={username}
            />
          )}
        </form.Subscribe>
        <Button type="submit" variant="primary" label={t('form.save')} isLoading={save.isPending} />
        <div role="status">{save.isSuccess ? <Text>{t('form.saved')}</Text> : null}</div>
        {save.isError && !serverError ? (
          <ErrorState error={save.error} title="form.name.failed" />
        ) : null}
      </VStack>
    </form>
  );
}
