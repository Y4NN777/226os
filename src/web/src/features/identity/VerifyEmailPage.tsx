import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useForm } from '@tanstack/react-form';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/http';
import { LoadingState } from '../../components/LoadingState';
import { useI18n } from '../../i18n/I18nProvider';
import { CardHead, SwitchLine } from './AuthCard';
import { FailureNotice, FocusRegion, RateLimitNotice } from './notices';
import { ResendCodeForm } from './ResendCodeForm';
import { useCountdown } from './useCountdown';
import { useFailure } from './useFailure';
import { useHashToken } from './useHashToken';
import { useInvalidFocus } from './useInvalidFocus';
import { isRefusedToken } from './violations';
import { checkToken, errorStatus } from './validation';

/** Where the page is: waiting for a code, submitting, verified, refused, or asking for a new code. */
type Phase = 'form' | 'checking' | 'done' | 'invalid' | 'resend';

/** Confirms the address with the emailed token, from the link fragment or a pasted code. */
export function VerifyEmailPage() {
  const { t } = useI18n();
  const hashToken = useHashToken();
  const [phase, setPhase] = useState<Phase>(hashToken === null ? 'form' : 'checking');
  const { failure, report, clear } = useFailure();
  const countdown = useCountdown();
  const startCountdown = countdown.start;
  const { formRef, focusFirstInvalid } = useInvalidFocus();

  const confirm = useCallback(
    async (token: string) => {
      clear();
      try {
        await api.call(() => api.client.POST('/auth/verify-email', { body: { token } }));
        setPhase('done');
      } catch (error) {
        if (isRefusedToken(error)) {
          setPhase('invalid');
          return;
        }
        if (error instanceof ApiError && error.code === 'RATE_LIMITED') {
          startCountdown(error.retryAfter ?? 0);
        }
        setPhase('form');
        report(error);
      }
    },
    [clear, report, startCountdown],
  );

  const form = useForm({
    defaultValues: { token: hashToken ?? '' },
    onSubmitInvalid: focusFirstInvalid,
    onSubmit: async ({ value }) => {
      if (countdown.seconds > 0) return;
      await confirm(value.token.trim());
    },
  });

  // Once per token: the first one at mount, a later one when a mail link only changes the fragment.
  const submittedToken = useRef<string | null>(null);
  const { setFieldValue } = form;
  useEffect(() => {
    if (hashToken === null || submittedToken.current === hashToken) return;
    submittedToken.current = hashToken;
    setFieldValue('token', hashToken);
    setPhase('checking');
    void confirm(hashToken.trim());
  }, [hashToken, confirm, setFieldValue]);

  if (phase === 'resend') {
    return (
      <ResendCodeForm
        onBack={() => {
          clear();
          form.reset();
          setPhase('form');
        }}
      />
    );
  }

  const resendButton = (
    <Button
      variant="ghost"
      label={t('identity.verify.resend')}
      onClick={() => {
        clear();
        setPhase('resend');
      }}
    />
  );

  if (phase === 'checking') {
    return (
      <VStack gap={4}>
        <CardHead title={t('identity.verify.title')} />
        <LoadingState label="identity.verify.checking" />
      </VStack>
    );
  }

  if (phase === 'done') {
    return (
      <FocusRegion role="status">
        <VStack gap={4}>
          <CardHead title={t('identity.verify.done.title')} lede={t('identity.verify.done.body')} />
          <Button
            className="acc-link-button"
            variant="primary"
            href="/connexion?next=/bienvenue"
            label={t('identity.verify.done.signIn')}
          />
        </VStack>
      </FocusRegion>
    );
  }

  if (phase === 'invalid') {
    return (
      <FocusRegion role="alert">
        <VStack gap={4}>
          <CardHead
            title={t('identity.code.invalid.title')}
            lede={t('identity.verify.invalid.body')}
          />
          <HStack gap={3} wrap="wrap">
            <Button
              variant="primary"
              label={t('identity.verify.invalid.retry')}
              onClick={() => {
                form.reset();
                setPhase('form');
              }}
            />
            <Button
              className="acc-link-button"
              href="/inscription"
              label={t('identity.verify.invalid.signUp')}
            />
          </HStack>
          <SwitchLine>{resendButton}</SwitchLine>
        </VStack>
      </FocusRegion>
    );
  }

  return (
    <VStack gap={5}>
      <CardHead title={t('identity.verify.title')} lede={t('identity.verify.intro')} />
      {failure ? (
        failure.error instanceof ApiError && failure.error.code === 'RATE_LIMITED' ? (
          <RateLimitNotice key={failure.n} />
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
            name="token"
            validators={{
              onBlur: ({ value }) => checkToken(value),
              onSubmit: ({ value }) => checkToken(value),
            }}
          >
            {(field) => {
              const key = field.state.meta.errors[0];
              return (
                <TextInput
                  label={t('identity.field.code')}
                  description={t('identity.field.code.description')}
                  value={field.state.value}
                  htmlName={field.name}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  hasAutoCorrect={false}
                  hasSpellCheck={false}
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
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
                width="100%"
                label={
                  countdown.seconds > 0
                    ? t('identity.limit.wait', { seconds: countdown.seconds })
                    : t('identity.verify.submit')
                }
                isLoading={isSubmitting}
                isDisabled={countdown.seconds > 0}
              />
            )}
          </form.Subscribe>
        </VStack>
      </form>
      <SwitchLine>{resendButton}</SwitchLine>
    </VStack>
  );
}
