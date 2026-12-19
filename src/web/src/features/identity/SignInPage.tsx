import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { useRouter, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { api, ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useApplySession, type SessionState } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { useI18n } from '../../i18n/I18nProvider';
import { CardHead, SwitchLine } from './AuthCard';
import { FailureNotice, FocusRegion, RateLimitNotice } from './notices';
import { PasswordField } from './PasswordField';
import { safeNext } from './routeSearch';
import { useCountdown } from './useCountdown';
import { useFailure } from './useFailure';
import { useInvalidFocus } from './useInvalidFocus';
import { checkEmail, checkPasswordPresent, errorStatus } from './validation';

type Credentials = components['schemas']['SignInRequest'];

/** Keeping the account failed for good: erased, or already kept from another window. */
class AccountNotKept extends Error {}

/** The failure notice of the sign-in form. */
function SignInNotice({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (error instanceof AccountNotKept) {
    return (
      <FocusRegion role="alert">
        <Banner
          status="error"
          title={t('identity.closing.gone.title')}
          description={t('identity.closing.gone.body')}
          collapsible={false}
        />
      </FocusRegion>
    );
  }
  if (error instanceof ApiError) {
    if (error.code === 'INVALID_CREDENTIALS' || error.code === 'UNAUTHENTICATED') {
      // One message for every credential failure: it never says which part was wrong.
      return (
        <FocusRegion role="alert">
          <Banner
            status="error"
            title={t('identity.signIn.bad.title')}
            description={t('identity.signIn.bad.body')}
            collapsible={false}
          />
        </FocusRegion>
      );
    }
    if (error.code === 'RATE_LIMITED') return <RateLimitNotice />;
  }
  return <FailureNotice error={error} />;
}

/**
 * The right password of an account that is closing (403 ACCOUNT_CLOSING, ADR-0019). Nothing is
 * cancelled until the person says so. `credentials` live in memory, for that one action.
 */
function ClosingAccount({
  credentials,
  onKept,
  onLeave,
}: {
  credentials: Credentials;
  onKept: (state: SessionState) => void;
  /** Back to the empty form, with what went wrong if anything. */
  onLeave: (error?: unknown) => void;
}) {
  const { t } = useI18n();
  const keep = useMutation({
    gcTime: 0, // the finished request, and the password in it, is dropped at once
    mutationFn: async () => {
      try {
        await api.call(() => api.client.POST('/auth/deletion/cancel', { body: credentials }));
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) throw new AccountNotKept();
        throw error;
      }
      return api.call(() => api.client.POST('/auth/sign-in', { body: credentials }));
    },
    onSuccess: onKept,
    onError: (error) => {
      if (error instanceof AccountNotKept) onLeave(error);
    },
  });
  return (
    <VStack gap={5}>
      <FocusRegion>
        <CardHead title={t('identity.closing.title')} />
      </FocusRegion>
      <Text as="p">{t('identity.closing.body')}</Text>
      {keep.isError ? <ErrorState error={keep.error} title="identity.error.title" /> : null}
      <Button
        variant="primary"
        width="100%"
        label={t('identity.closing.keep')}
        isLoading={keep.isPending}
        onClick={() => {
          keep.mutate();
        }}
      />
      <Button
        variant="ghost"
        width="100%"
        label={t('identity.closing.leave')}
        isDisabled={keep.isPending}
        onClick={() => {
          onLeave();
        }}
      />
    </VStack>
  );
}

/** Sign-in; on success returns to `next` when it is a safe same-origin path. */
export function SignInPage() {
  const { t } = useI18n();
  const router = useRouter();
  const applySession = useApplySession();
  const next = safeNext(useSearch({ strict: false }).next);
  const { failure, report, clear } = useFailure();
  const countdown = useCountdown();
  const { formRef, focusFirstInvalid } = useInvalidFocus();
  const [closing, setClosing] = useState<Credentials | null>(null);

  const enter = (state: SessionState) => {
    applySession(state);
    router.history.push(next ?? '/');
  };

  const form = useForm({
    defaultValues: { email: '', password: '' },
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value, formApi }) => {
      if (countdown.seconds > 0) return;
      clear();
      const credentials = { email: value.email.trim(), password: value.password };
      try {
        enter(await api.call(() => api.client.POST('/auth/sign-in', { body: credentials })));
      } catch (error) {
        if (error instanceof ApiError && error.code === 'ACCOUNT_CLOSING') {
          formApi.setFieldValue('password', '');
          setClosing(credentials);
          return;
        }
        if (error instanceof ApiError) {
          if (error.code === 'RATE_LIMITED') countdown.start(error.retryAfter ?? 0);
          if (error.status === 401) formApi.setFieldValue('password', '');
        }
        report(error);
      }
    },
  });

  const withNext = (path: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

  if (closing) {
    return (
      <ClosingAccount
        credentials={closing}
        onKept={enter}
        onLeave={(error) => {
          setClosing(null);
          if (error) report(error);
        }}
      />
    );
  }

  return (
    <VStack gap={5}>
      <CardHead title={t('identity.signIn.heading')} />
      {failure ? <SignInNotice key={failure.n} error={failure.error} /> : null}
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
            name="email"
            validators={{
              onBlur: ({ value }) => checkEmail(value),
              onSubmit: ({ value }) => checkEmail(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0];
              return (
                <TextInput
                  label={t('identity.field.email')}
                  type="email"
                  value={field.state.value}
                  htmlName={field.name}
                  autoComplete="username"
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
                  {...errorStatus(key ? t(key) : undefined)}
                />
              );
            }}
          </form.Field>
          <form.Field
            name="password"
            validators={{
              onBlur: ({ value }) => checkPasswordPresent(value),
              onSubmit: ({ value }) => checkPasswordPresent(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0];
              return (
                <PasswordField
                  label={t('identity.field.password')}
                  value={field.state.value}
                  name={field.name}
                  autoComplete="current-password"
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
                  error={key ? t(key) : undefined}
                  labelEnd={<Link href="/mot-de-passe-oublie">{t('identity.signIn.forgot')}</Link>}
                />
              );
            }}
          </form.Field>
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                variant="primary"
                width="100%"
                label={
                  countdown.seconds > 0
                    ? t('identity.limit.wait', { seconds: countdown.seconds })
                    : t('identity.signIn.submit')
                }
                isLoading={isSubmitting}
                isDisabled={countdown.seconds > 0}
              />
            )}
          </form.Subscribe>
        </VStack>
      </form>
      <SwitchLine>
        {t('identity.signIn.noAccount')}{' '}
        <Link href={withNext('/inscription')}>{t('identity.signIn.signUp')}</Link>
      </SwitchLine>
    </VStack>
  );
}
