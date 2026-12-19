import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import { countryName } from '../../components/CountryCode';
import { countryOptions } from '../../components/countries';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { TagField, toSlug } from '../../components/TagField';
import { languageOptions, topicOf, topicOptions } from '../../components/tagOptions';
import { useI18n } from '../../i18n/I18nProvider';
import type { Locale } from '../../i18n/messages';
import { languageName } from '../discover/present';
import { FailureNotice } from '../identity/notices';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import { useSaveProfileField, type MyProfile } from '../profile/queries';
import {
  bodyOf,
  checkItem,
  emptyOf,
  intents,
  isIntent,
  MAX_LANGUAGES,
  MAX_SKILLS,
  parseList,
  profileItems,
  type ProfileItem,
} from '../profile/validate';
import { ProfileLinks } from './ProfileLinks';
import { SettingRow, SettingRows } from './SettingRow';
import { useMe } from './useMe';

/** The form of one field, with what is stored already in it. */
function ItemForm({
  item,
  username,
  stored,
  onDone,
}: {
  item: ProfileItem;
  username: string;
  stored: string;
  onDone: () => void;
}) {
  const { t, locale } = useI18n();
  const save = useSaveProfileField(username);
  const [serverInvalid, setServerInvalid] = useState(false);
  const [failure, setFailure] = useState<{ n: number; error: unknown } | null>(null);
  const label = t(`profile.item.${item}`);

  const form = useForm({
    defaultValues: { value: stored },
    onSubmit: async ({ value }) => {
      setServerInvalid(false);
      setFailure(null);
      try {
        await save.mutateAsync(bodyOf(item, value.value));
        onDone();
      } catch (error) {
        const onField =
          error instanceof ApiError &&
          error.violations.some(
            (violation) => violationName(violation.field).split('/')[0] === item,
          );
        if (onField) setServerInvalid(true);
        else setFailure((previous) => ({ n: (previous?.n ?? 0) + 1, error }));
      }
    },
  });

  const actions = (
    <HStack gap={2} wrap="wrap">
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button
            type="submit"
            variant="primary"
            label={t('form.save')}
            isLoading={isSubmitting || save.isPending}
          />
        )}
      </form.Subscribe>
      {stored ? (
        <Button
          variant="ghost"
          label={t('profile.links.remove', { field: label })}
          isDisabled={save.isPending}
          onClick={() => {
            setServerInvalid(false);
            setFailure(null);
            save.mutate(emptyOf(item), {
              onSuccess: onDone,
              onError: (error) => {
                setFailure((previous) => ({ n: (previous?.n ?? 0) + 1, error }));
              },
            });
          }}
        />
      ) : null}
    </HStack>
  );

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <VStack gap={2}>
        <Text as="p" type="supporting">
          {t(`profile.item.${item}.value`)}
        </Text>
        <form.Field name="value" validators={{ onSubmit: ({ value }) => checkItem(item, value) }}>
          {(field) => {
            const key =
              field.state.meta.errors[0] ??
              (serverInvalid ? (`profile.err.${item}` as const) : undefined);
            const status = errorStatus(key ? t(key) : undefined);
            const change = (value: string) => {
              setServerInvalid(false);
              field.handleChange(value);
            };
            if (item === 'intent') {
              return (
                <RadioList label={label} value={field.state.value} onChange={change}>
                  {intents.map((intent) => (
                    <RadioListItem
                      key={intent}
                      value={intent}
                      label={t(`profile.intent.${intent}`)}
                    />
                  ))}
                </RadioList>
              );
            }
            if (item === 'bio') {
              return (
                <TextArea
                  label={label}
                  description={t('profile.item.bio.hint')}
                  width="100%"
                  rows={3}
                  value={field.state.value}
                  htmlName={field.name}
                  onChange={change}
                  {...status}
                />
              );
            }
            if (item === 'country') {
              return (
                <Selector
                  label={label}
                  placeholder={t('profile.item.country.placeholder')}
                  hasSearch
                  width="100%"
                  options={countryOptions([], locale)}
                  value={field.state.value}
                  onChange={change}
                  {...status}
                />
              );
            }
            const isLanguages = item === 'languages';
            return (
              <TagField
                label={label}
                description={t(`profile.item.${item}.hint`)}
                options={isLanguages ? languageOptions(locale) : topicOptions(locale)}
                isClosed={isLanguages}
                normalize={toSlug}
                max={isLanguages ? MAX_LANGUAGES : MAX_SKILLS}
                value={parseList(field.state.value)}
                onChange={(next) => {
                  change(next.join(', '));
                }}
                {...status}
              />
            );
          }}
        </form.Field>
        {actions}
        {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      </VStack>
    </form>
  );
}

/** What is stored, as the form edits it. */
function storedOf(item: ProfileItem, profile: MyProfile): string {
  switch (item) {
    case 'languages':
      return profile.languages.join(', ');
    case 'skills':
      return profile.skills.join(', ');
    default:
      return profile[item] ?? '';
  }
}

/** The same value as a person reads it. */
function useWritten() {
  const { t, locale } = useI18n();
  return (item: ProfileItem, value: string): string => {
    if (!value) return t('profile.item.none');
    switch (item) {
      case 'intent':
        return isIntent(value) ? t(`profile.intent.${value}`) : value;
      case 'country':
        return countryName(value, locale);
      case 'languages':
        return parseList(value)
          .map((code) => languageName(code, locale))
          .join(', ');
      case 'skills':
        return parseList(value)
          .map((slug) => topicName(slug, locale))
          .join(', ');
      case 'bio':
        return value;
    }
  };
}

function topicName(slug: string, locale: Locale): string {
  return topicOf(slug)?.[locale] ?? slug;
}

/** « Profil public »: each field with what it holds, and its form on request; then the links, with their audience. */
export function ProfileFields() {
  const { t } = useI18n();
  const me = useMe();
  const written = useWritten();
  if (me.isPending) return <LoadingState />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  const { profile } = me.data;
  return (
    <SettingRows>
      {profileItems.map((item) => {
        const stored = storedOf(item, profile);
        return (
          <SettingRow
            key={item}
            label={t(`profile.item.${item}`)}
            value={written(item, stored)}
            action={t(stored ? 'settings.row.edit' : 'settings.row.add')}
          >
            {(close) => (
              <ItemForm item={item} username={profile.username} stored={stored} onDone={close} />
            )}
          </SettingRow>
        );
      })}
      <ProfileLinks profile={profile} />
    </SettingRows>
  );
}
