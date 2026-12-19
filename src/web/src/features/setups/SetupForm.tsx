import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { ApiError } from '../../api/http';
import { ErrorState } from '../../components/ErrorState';
import { FilterChips } from '../../components/FilterChips';
import { TagField } from '../../components/TagField';
import { useI18n } from '../../i18n/I18nProvider';
import { trades } from '../home/trades';
import { FocusRegion } from '../identity/notices';
import { useFailure } from '../identity/useFailure';
import { useInvalidFocus } from '../identity/useInvalidFocus';
import { errorStatus } from '../identity/validation';
import { useCreateSetup } from './api';
import { FilesField } from './FilesField';
import type { SetupSource } from './types';
import {
  checkDraft,
  secretErrors,
  serverErrors,
  toCreate,
  type SetupDraft,
  type SetupErrors,
  type SetupField,
} from './validate';

const sources = ['github', 'files', 'text'] as const satisfies readonly SetupSource[];

/** Suggestions only: a member can write any other tool. */
const toolOptions = [
  'Claude Code',
  'Codex CLI',
  'Cursor',
  'GitHub Copilot',
  'OpenCode',
  'Aider',
  'VS Code',
  'Neovim',
  'JetBrains',
  'Jupyter',
  'GitHub Actions',
  'Docker',
  'Ollama',
].map((name) => ({ value: name, label: name }));

const emptyDraft: SetupDraft = {
  source: 'github',
  url: '',
  imported: null,
  text: '',
  title: '',
  summary: '',
  tools: [],
  professions: [],
  steps: '',
  lesson: '',
};

/**
 * The form of a setup. The draft stays in the page after any failure, so that publishing again is one click. A key or a
 * password is pointed out while typing; the other problems only after a first try.
 */
export function SetupForm() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useCreateSetup();
  const { failure, report, clear } = useFailure();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const filesRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [isChecked, setChecked] = useState(false);
  const [refused, setRefused] = useState<SetupErrors>({});
  const [refusedPaths, setRefusedPaths] = useState<string[]>([]);

  const problems = { ...checkDraft(draft), ...secretErrors(draft) };
  const errors: SetupErrors = {
    ...refused,
    ...(isChecked ? problems : secretErrors(draft)),
  };
  const status = (field: SetupField) => errorStatus(errors[field] ? t(errors[field]) : undefined);

  const change = (next: Partial<SetupDraft>, field?: SetupField) => {
    setDraft((current) => ({ ...current, ...next }));
    if (field) setRefused((current) => ({ ...current, [field]: undefined }));
  };
  /** Props shared by the plain text fields. */
  const text = (field: 'url' | 'text' | 'title' | 'summary' | 'steps' | 'lesson') => ({
    value: draft[field],
    htmlName: field,
    width: '100%',
    onChange: (value: string) => {
      change({ [field]: value }, field);
    },
    ...status(field),
  });

  /** The source comes first in the form, and a group of buttons cannot be marked invalid: it is focused by hand. */
  const focusProblem = (found: SetupErrors) => {
    if (found.files) filesRef.current?.focus();
    else focusFirstInvalid();
  };

  const submit = () => {
    if (create.isPending) return;
    clear();
    setChecked(true);
    setRefused({});
    setRefusedPaths([]);
    if (Object.keys(problems).length > 0) {
      focusProblem(problems);
      return;
    }
    const body = toCreate(draft);
    create.mutate(body, {
      onSuccess: ({ id }) => {
        void navigate({ to: '/connect/facons/$setupId', params: { setupId: id } });
      },
      onError: (error) => {
        const answer = serverErrors(error, body.files ?? []);
        setRefused(answer.errors);
        setRefusedPaths(answer.refusedPaths);
        if (Object.keys(answer.errors).length > 0) focusProblem(answer.errors);
        else report(error);
      },
    });
  };

  return (
    <form
      ref={formRef}
      className="setups-form"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {failure ? (
        <FocusRegion key={failure.n}>
          {failure.error instanceof ApiError && failure.error.code === 'STATE_CONFLICT' ? (
            <div role="alert">
              <Banner
                status="warning"
                title={t('setups.publish.failed')}
                description={t('setups.err.tooMany')}
                collapsible={false}
              />
            </div>
          ) : (
            <ErrorState error={failure.error} title="setups.publish.failed" />
          )}
        </FocusRegion>
      ) : null}
      <fieldset className="setups-from">
        <legend>{t('setups.from')}</legend>
        <FilterChips
          label={t('setups.from')}
          chips={sources.map((value) => ({ value, label: t(`setups.from.${value}`) }))}
          value={draft.source}
          onChange={(source) => {
            if (source) change({ source });
          }}
        />
        {draft.source === 'github' ? (
          <TextInput
            label={t('setups.url')}
            description={t('setups.url.hint')}
            placeholder="https://github.com/nom/depot/tree/main/skills"
            type="url"
            autoCapitalize="none"
            hasAutoCorrect={false}
            hasSpellCheck={false}
            {...text('url')}
          />
        ) : null}
        {draft.source === 'files' ? (
          <FilesField
            result={draft.imported}
            error={errors.files}
            refusedPaths={refusedPaths}
            zoneRef={filesRef}
            onChange={(imported) => {
              setRefusedPaths([]);
              change({ imported }, 'files');
            }}
          />
        ) : null}
        {draft.source === 'text' ? (
          <div className="setups-code">
            <TextArea
              label={t('setups.text')}
              placeholder={t('setups.text.placeholder')}
              rows={5}
              hasSpellCheck={false}
              {...text('text')}
            />
          </div>
        ) : null}
      </fieldset>
      <TextInput
        label={t('setups.name')}
        placeholder={t('setups.name.placeholder')}
        {...text('title')}
      />
      <TextInput label={t('setups.summary')} {...text('summary')} />
      <div className="setups-two">
        <TagField
          label={t('setups.tools')}
          description={t('setups.tools.hint')}
          placeholder={t('setups.tools.placeholder')}
          options={toolOptions}
          max={4}
          value={draft.tools}
          onChange={(tools) => {
            change({ tools }, 'tools');
          }}
          {...status('tools')}
        />
        <TagField
          label={t('setups.professions')}
          description={t('setups.professions.hint')}
          placeholder={t('setups.professions.placeholder')}
          options={trades.map(({ id, label }) => ({ value: id, label: t(label) }))}
          isClosed
          max={3}
          value={draft.professions}
          onChange={(ids) => {
            const professions = trades.map(({ id }) => id).filter((id) => ids.includes(id));
            change({ professions }, 'professions');
          }}
          {...status('professions')}
        />
      </div>
      <TextArea
        label={t('setups.steps')}
        description={t('setups.steps.hint')}
        placeholder={t('setups.steps.placeholder')}
        rows={4}
        {...text('steps')}
      />
      <TextInput
        label={t('setups.lesson')}
        description={t('setups.lesson.hint')}
        {...text('lesson')}
      />
      <div>
        <Button
          type="submit"
          variant="primary"
          label={t('setups.publish')}
          isLoading={create.isPending}
        />
      </div>
    </form>
  );
}
