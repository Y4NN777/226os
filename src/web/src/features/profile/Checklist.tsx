import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import { countryOptions } from '../../components/countries';
import { Section } from '../../components/Section';
import { TagField, toSlug } from '../../components/TagField';
import { languageOptions, topicOptions } from '../../components/tagOptions';
import { useI18n } from '../../i18n/I18nProvider';
import { FailureNotice } from '../identity/notices';
import { errorStatus } from '../identity/validation';
import { violationName } from '../identity/violations';
import { useMe } from '../settings/useMe';
import { useSaveProfileField } from './queries';
import {
  bodyOf,
  checkItem,
  checklistItems,
  intents,
  MAX_LANGUAGES,
  MAX_SKILLS,
  parseList,
  type ChecklistItem,
} from './validate';

/** The inline form for one checklist item; saves with `useSaveProfileField`. */
function ItemForm({ item, username }: { item: ChecklistItem; username: string }) {
  const { t, locale } = useI18n();
  const save = useSaveProfileField(username);
  const [serverInvalid, setServerInvalid] = useState(false);
  const [failure, setFailure] = useState<{ n: number; error: unknown } | null>(null);
  const label = t(`profile.item.${item}`);

  const form = useForm({
    defaultValues: { value: '' },
    onSubmit: async ({ value }) => {
      setServerInvalid(false);
      setFailure(null);
      try {
        await save.mutateAsync(bodyOf(item, value.value));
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

  const submit = (
    <form.Subscribe selector={(state) => state.isSubmitting}>
      {(isSubmitting) => (
        <IconButton
          type="submit"
          label={t('profile.item.save', { field: label })}
          icon={<Icon icon="check" />}
          isDisabled={isSubmitting}
        />
      )}
    </form.Subscribe>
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
        {item === 'github' ? (
          <Text as="p" type="supporting">
            {t('profile.links.warning')}
          </Text>
        ) : null}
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
                <HStack gap={2} vAlign="end" wrap="wrap">
                  <RadioList label={label} value={field.state.value} onChange={change}>
                    {intents.map((intent) => (
                      <RadioListItem
                        key={intent}
                        value={intent}
                        label={t(`profile.intent.${intent}`)}
                      />
                    ))}
                  </RadioList>
                  {submit}
                </HStack>
              );
            }
            if (item === 'open_to_collab') {
              return (
                <HStack gap={2} vAlign="end">
                  <CheckboxInput
                    label={label}
                    description={t('profile.item.open_to_collab.hint')}
                    value={field.state.value === 'true'}
                    onChange={(checked) => {
                      change(String(checked));
                    }}
                    {...status}
                  />
                  {submit}
                </HStack>
              );
            }
            if (item === 'bio') {
              return (
                <HStack gap={2} vAlign="end">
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
                  {submit}
                </HStack>
              );
            }
            if (item === 'country') {
              return (
                <HStack gap={2} vAlign="end">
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
                  {submit}
                </HStack>
              );
            }
            if (item === 'languages' || item === 'skills') {
              const isLanguages = item === 'languages';
              return (
                <HStack gap={2} vAlign="end">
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
                  {submit}
                </HStack>
              );
            }
            return (
              <HStack gap={2} vAlign="end">
                <TextInput
                  label={label}
                  description={t(`profile.item.${item}.hint`)}
                  width="100%"
                  value={field.state.value}
                  htmlName={field.name}
                  autoCapitalize="none"
                  hasAutoCorrect={false}
                  hasSpellCheck={false}
                  onChange={change}
                  {...status}
                />
                {submit}
              </HStack>
            );
          }}
        </form.Field>
        {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      </VStack>
    </form>
  );
}

/**
 * The member's own completion checklist: the server says which fields are still empty
 * (`checklist_missing`), the meter follows, each item is completed in place, and the card
 * is gone at 100 %. Mounted by the profile page only when the profile is the caller's own.
 */
export function Checklist({ username }: { username: string }) {
  const { t } = useI18n();
  const me = useMe();
  if (!me.data) return null;
  const missing = checklistItems.filter((item) => me.data.profile.checklist_missing.includes(item));
  if (missing.length === 0) return null;
  const done = checklistItems.length - missing.length;
  const percent = Math.round((done / checklistItems.length) * 100);

  return (
    // The prototype's setup header: the title, and the meter with its done/total count.
    <div className="profile-checklist">
      <Section
        title={t('profile.checklist.title')}
        isPanel
        actions={
          <div className="profile-checklist-progress">
            <ProgressBar
              label={t('profile.checklist.progress')}
              isLabelHidden
              value={percent}
              hasValueLabel
              formatValueLabel={() => `${String(done)}/${String(checklistItems.length)}`}
            />
          </div>
        }
      >
        <VStack as="ul" gap={4}>
          {missing.map((item) => (
            <li key={item}>
              <ItemForm item={item} username={username} />
            </li>
          ))}
        </VStack>
      </Section>
    </div>
  );
}
