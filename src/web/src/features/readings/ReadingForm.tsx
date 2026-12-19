import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { FailureNotice } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import { violationsByName } from '../identity/violations';
import type { IndustryTheme } from '../industry/queries';
import { industryThemes } from '../industry/routeSearch';
import { useShareReading, type ReadingDraft } from './queries';
import './readings.css';

type Field = 'url' | 'title' | 'reason' | 'theme';
type Errors = Partial<Record<Field, MessageKey>>;

const langs = ['fr', 'en'] as const satisfies readonly ReadingDraft['lang'][];
const keyOf: Record<Field, MessageKey> = {
  url: 'readings.err.url',
  title: 'readings.err.title',
  reason: 'readings.err.reason',
  theme: 'readings.err.theme',
};
const size = (value: string) => Array.from(value.trim()).length;

/** The server decides; this only saves a round trip. */
function check(draft: { url: string; title: string; reason: string; theme: unknown }): Errors {
  const errors: Errors = {};
  if (!/^https:\/\/[^\s/]+\.[^\s/]{2,}/.test(draft.url.trim())) errors.url = keyOf.url;
  if (size(draft.title) < 3 || size(draft.title) > 150) errors.title = keyOf.title;
  if (size(draft.reason) < 20 || size(draft.reason) > 280) errors.reason = keyOf.reason;
  if (!draft.theme) errors.theme = keyOf.theme;
  return errors;
}

/** What the server says about a field, or nothing when the refusal is about something else. */
function serverErrors(error: unknown): Errors {
  if (!(error instanceof ApiError)) return {};
  const errors: Errors = {};
  for (const [name, code] of violationsByName(error)) {
    const field = (Object.keys(keyOf) as Field[]).find((known) => known === name);
    if (field) errors[field] = code === 'duplicate' ? 'readings.err.duplicate' : keyOf[field];
  }
  return errors;
}

/** Recommends a page in the member's own words. Nothing is read from the address they give. */
export function ReadingForm({
  theme: initialTheme,
  onDone,
}: {
  theme?: IndustryTheme;
  /** Called with the theme of what was shared, or with nothing when the member gives up. */
  onDone: (shared?: IndustryTheme) => void;
}) {
  const { t, locale } = useI18n();
  const share = useShareReading();
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [theme, setTheme] = useState<IndustryTheme | null>(initialTheme ?? null);
  const [lang, setLang] = useState<ReadingDraft['lang']>(locale);
  const [errors, setErrors] = useState<Errors>({});
  const status = (field: Field) => errorStatus(errors[field] ? t(errors[field]) : undefined);

  const submit = () => {
    if (share.isPending) return;
    clear();
    const found = check({ url, title, reason, theme });
    setErrors(found);
    if (!theme || Object.keys(found).length > 0) {
      focusFirstInvalid();
      return;
    }
    share.mutate(
      { url: url.trim(), title: title.trim(), reason: reason.trim(), theme, lang },
      {
        onSuccess: () => {
          onDone(theme);
        },
        onError: (error) => {
          const refused = serverErrors(error);
          setErrors(refused);
          if (Object.keys(refused).length > 0) focusFirstInvalid();
          else report(error);
        },
      },
    );
  };

  return (
    <form
      ref={formRef}
      className="readings-form"
      aria-label={t('readings.share')}
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {failure ? <FailureNotice key={failure.n} error={failure.error} /> : null}
      <TextInput
        label={t('readings.url')}
        description={t('readings.url.hint')}
        placeholder="https://"
        width="100%"
        value={url}
        onChange={setUrl}
        {...status('url')}
      />
      <TextInput
        label={t('readings.name')}
        width="100%"
        value={title}
        onChange={setTitle}
        {...status('title')}
      />
      <TextArea
        label={t('readings.reason')}
        description={t('readings.reason.hint')}
        rows={2}
        width="100%"
        value={reason}
        onChange={setReason}
        {...status('reason')}
      />
      <div className="readings-form-row">
        <Selector
          label={t('readings.theme')}
          hasClear
          placeholder={t('readings.theme.placeholder')}
          width="100%"
          options={industryThemes.map((value) => ({ value, label: t(`industry.theme.${value}`) }))}
          value={theme}
          onChange={(value) => {
            setTheme(industryThemes.find((known) => known === value) ?? null);
          }}
          {...status('theme')}
        />
        <Selector
          label={t('readings.lang')}
          width="100%"
          options={langs.map((value) => ({ value, label: t(`learn.lang.${value}`) }))}
          value={lang}
          onChange={(value) => {
            setLang(langs.find((known) => known === value) ?? lang);
          }}
        />
      </div>
      <div className="readings-form-actions">
        <Button
          type="submit"
          variant="primary"
          label={t('readings.send')}
          isLoading={share.isPending}
        />
        <Button
          variant="ghost"
          label={t('readings.cancel')}
          onClick={() => {
            onDone();
          }}
        />
      </div>
    </form>
  );
}
