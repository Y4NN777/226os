import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { forgetSession, useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { FocusRegion } from '../identity/notices';
import { PasswordField } from '../identity/PasswordField';
import { checkPasswordPresent } from '../identity/validation';
import { violationsByName } from '../identity/violations';
import { SettingRow, SettingRows } from './SettingRow';
import { useMe } from './useMe';

type AccountExport = components['schemas']['AccountExport'];

/** Hands the file to the browser; nothing is kept in the page once it has it. */
function saveFile(data: AccountExport) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `open-stack-${data.exported_at.slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function hasCode(error: unknown, code: ApiError['code']) {
  return error instanceof ApiError && error.code === code;
}

function TeamLink() {
  const { t } = useI18n();
  return <Link href="/aide">{t('data.team')}</Link>;
}

function Download() {
  const { t } = useI18n();
  const download = useMutation({
    mutationFn: async () => {
      const data = await api.call(() => api.client.GET('/me/export'));
      saveFile(data);
      return data.complete;
    },
  });
  return (
    <SettingRow
      label={t('data.export.title')}
      value={t('data.export.text')}
      control={
        <Button
          label={t('data.export.action')}
          variant="secondary"
          isLoading={download.isPending}
          onClick={() => {
            download.mutate();
          }}
        />
      }
      note={
        <>
          <div role="status">
            {download.isSuccess ? <Text as="p">{t('data.export.done')}</Text> : null}
            {download.data === false ? (
              <Text as="p">
                {t('data.export.partial')} <TeamLink />
              </Text>
            ) : null}
          </div>
          {download.isError ? (
            hasCode(download.error, 'RATE_LIMITED') ? (
              <Text as="p">{t('data.export.limit')}</Text>
            ) : (
              <ErrorState error={download.error} />
            )
          ) : null}
        </>
      }
    />
  );
}

/** What the person must know before they ask, in the order it happens. */
const consequences = [
  'data.delete.now',
  'data.delete.delay',
  'data.delete.stays',
  'data.delete.projects',
  'data.delete.backups',
] as const satisfies readonly MessageKey[];

/** Deletion was switched off while the person was asking. */
function DeletionClosed() {
  const { t } = useI18n();
  return (
    <Banner
      status="info"
      title={t('data.delete.off')}
      description={
        <>
          {t('data.delete.off.text')} <TeamLink />
        </>
      }
      collapsible={false}
    />
  );
}

/** The deletion as the server has it: the password is asked only where it is open. */
function DeletionSection({ onClosed }: { onClosed: (eraseAfter: string) => void }) {
  const { t } = useI18n();
  const me = useMe();
  if (me.isPending)
    return (
      <li>
        <LoadingState rows={1} />
      </li>
    );
  if (me.isError)
    return (
      <li>
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      </li>
    );
  if (!me.data.account_deletion_open) {
    return (
      <SettingRow
        label={t('data.delete.title')}
        value={t('data.delete.off')}
        control={<TeamLink />}
      />
    );
  }
  return (
    <SettingRow
      label={t('data.delete.title')}
      value={t('data.delete.hint')}
      action={t('data.delete.open')}
    >
      {() => <Deletion onClosed={onClosed} />}
    </SettingRow>
  );
}

/**
 * The deletion of the account (ADR-0019). The password stays in this component's memory, for this
 * one request. A 503 means it was switched off in the meantime: the form gives way to the truth.
 */
function Deletion({ onClosed }: { onClosed: (eraseAfter: string) => void }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const remove = useMutation({
    gcTime: 0, // the finished request, and the password in it, is dropped at once
    mutationFn: () => api.call(() => api.client.POST('/me/deletion', { body: { password } })),
    onSuccess: async ({ erase_after }) => {
      onClosed(erase_after);
      await forgetSession(queryClient);
    },
    onError: (error) => {
      setPassword('');
      if (error instanceof ApiError && violationsByName(error).has('password')) {
        setProblem('data.delete.password.wrong');
      }
    },
  });

  // The state said open, and the server has changed its mind since.
  if (hasCode(remove.error, 'SERVICE_UNAVAILABLE')) {
    return (
      <FocusRegion role="alert">
        <DeletionClosed />
      </FocusRegion>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (remove.isPending) return;
        const missing = checkPasswordPresent(password);
        setProblem(missing ?? null);
        if (!missing) remove.mutate();
      }}
    >
      <VStack gap={3} hAlign="start">
        <ul className="settings-consequences">
          {consequences.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ul>
        <Text as="p">{t('data.delete.password.hint')}</Text>
        <div className="settings-password">
          <PasswordField
            label={t('identity.field.password')}
            value={password}
            name="password"
            autoComplete="current-password"
            onBlur={() => undefined}
            onChange={(value) => {
              setProblem(null);
              remove.reset();
              setPassword(value);
            }}
            error={problem ? t(problem) : undefined}
          />
        </div>
        <Button
          type="submit"
          variant="destructive"
          label={t('data.delete.action')}
          isLoading={remove.isPending}
        />
        {remove.isError && !problem ? <ErrorState error={remove.error} /> : null}
      </VStack>
    </form>
  );
}

/** « Vos données »: take them with you first, then leave if you wish. */
export function YourData() {
  const { t, locale } = useI18n();
  const session = useSession();
  // Kept here: the answer must stay on screen once the session it ended is gone.
  const [eraseAfter, setEraseAfter] = useState<string | null>(null);

  if (eraseAfter !== null) {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
      new Date(eraseAfter),
    );
    return (
      <FocusRegion role="status">
        <Banner
          status="info"
          title={t('data.delete.done', { date })}
          description={t('data.delete.done.text')}
          collapsible={false}
        />
      </FocusRegion>
    );
  }
  if (session.isPending) return null;
  if (session.data?.authenticated !== true) {
    return (
      <Link href="/connexion?next=%2Fparametres" isStandalone>
        {t('data.signIn')}
      </Link>
    );
  }
  return (
    <SettingRows>
      <Download />
      <DeletionSection onClosed={setEraseAfter} />
    </SettingRows>
  );
}
