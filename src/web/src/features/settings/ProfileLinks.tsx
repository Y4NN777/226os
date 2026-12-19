import { Button } from '@astryxdesign/core/Button';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import { useState } from 'react';
import { ApiError } from '../../api/http';
import type { components } from '../../api/schema';
import { useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useI18n } from '../../i18n/I18nProvider';
import type { MessageKey } from '../../i18n/messages';
import { errorStatus } from '../identity/validation';
import { violationsByName } from '../identity/violations';
import { portfolioProblem } from '../profile/portfolio';
import { useSaveProfileField, type MyProfile, type ProfileUpdate } from '../profile/queries';
import { checkItem } from '../profile/validate';
import { useMe } from './useMe';

type Audience = components['schemas']['FieldVisibility'];

/** Audiences, most open first; the same words as the visibility of the whole profile. */
const audiences = ['public', 'members', 'private'] as const satisfies readonly Audience[];

/** What differs from one link to the other. */
interface LinkKind {
  /** The field of the contract, also its name in a server violation. */
  field: 'github' | 'portfolio_url';
  label: MessageKey;
  hint: MessageKey;
  placeholder: MessageKey;
  audience: (profile: MyProfile) => Audience | undefined;
  /** The message of the first problem with a trimmed value, or undefined. */
  check: (value: string) => MessageKey | undefined;
  /** The message of a refusal by the server. */
  refused: (code: string) => MessageKey;
  save: (value: string, audience: Audience) => ProfileUpdate;
  remove: ProfileUpdate;
}

const github: LinkKind = {
  field: 'github',
  label: 'profile.github',
  hint: 'profile.item.github.hint',
  placeholder: 'profile.github.placeholder',
  audience: (profile) => profile.field_visibility.github,
  check: (value) => checkItem('github', value),
  refused: () => 'profile.err.github',
  save: (value, audience) => ({ github: value, field_visibility: { github: audience } }),
  remove: { github: null },
};

const portfolio: LinkKind = {
  field: 'portfolio_url',
  label: 'profile.portfolio',
  hint: 'profile.portfolio.hint',
  placeholder: 'profile.portfolio.placeholder',
  audience: (profile) => profile.field_visibility.portfolio,
  check: portfolioProblem,
  refused: (code) =>
    code === 'too_long' ? 'profile.err.portfolio.tooLong' : 'profile.err.portfolio',
  save: (value, audience) => ({ portfolio_url: value, field_visibility: { portfolio: audience } }),
  remove: { portfolio_url: null },
};

/** One link: its value, who sees it, and a way to take it away. */
function LinkForm({ kind, profile }: { kind: LinkKind; profile: MyProfile }) {
  const { t } = useI18n();
  const mutation = useSaveProfileField(profile.username);
  const stored = profile[kind.field];
  const [value, setValue] = useState(stored ?? '');
  const [audience, setAudience] = useState<Audience>(kind.audience(profile) ?? 'public');
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const label = t(kind.label);

  const reset = () => {
    setProblem(null);
    mutation.reset();
  };
  const send = (body: ProfileUpdate) => {
    setProblem(null);
    mutation.mutate(body, {
      onSuccess: (saved) => {
        setValue(saved[kind.field] ?? '');
      },
      onError: (error) => {
        const code = error instanceof ApiError ? violationsByName(error).get(kind.field) : null;
        if (code) setProblem(kind.refused(code));
      },
    });
  };

  return (
    <div role="group" aria-label={label}>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (mutation.isPending) return;
          const next = value.trim();
          const invalid = kind.check(next);
          if (invalid) {
            reset();
            setProblem(invalid);
          } else {
            send(kind.save(next, audience));
          }
        }}
      >
        <VStack gap={3} hAlign="start">
          <TextInput
            label={label}
            description={t(kind.hint)}
            placeholder={t(kind.placeholder)}
            width="100%"
            value={value}
            htmlName={kind.field}
            autoComplete="off"
            autoCapitalize="none"
            hasAutoCorrect={false}
            hasSpellCheck={false}
            onChange={(next) => {
              reset();
              setValue(next);
            }}
            {...errorStatus(problem ? t(problem) : undefined)}
          />
          <SegmentedControl
            label={t('profile.links.audience')}
            value={audience}
            onChange={(next) => {
              const found = audiences.find((option) => option === next);
              if (!found) return;
              reset();
              setAudience(found);
            }}
          >
            {audiences.map((option) => (
              <SegmentedControlItem
                key={option}
                value={option}
                label={t(`settings.visibility.${option}`)}
              />
            ))}
          </SegmentedControl>
          <HStack gap={2} wrap="wrap">
            <Button
              type="submit"
              variant="secondary"
              label={t('profile.item.save', { field: label })}
              isLoading={mutation.isPending}
            />
            {stored ? (
              <Button
                variant="ghost"
                label={t('profile.links.remove', { field: label })}
                isDisabled={mutation.isPending}
                onClick={() => {
                  send(kind.remove);
                }}
              />
            ) : null}
          </HStack>
          <div role="status">
            {mutation.isSuccess ? (
              <Text>{t(stored ? 'profile.links.saved' : 'profile.links.removed')}</Text>
            ) : null}
          </div>
          {mutation.isError && !problem ? <ErrorState error={mutation.error} /> : null}
        </VStack>
      </form>
    </div>
  );
}

/** « Liens »: where else the member can be found. Each link has its own audience. */
export function ProfileLinks() {
  const { t } = useI18n();
  const session = useSession();
  const me = useMe();
  if (session.isPending) return null;
  if (session.data?.authenticated !== true) {
    return (
      <Link href="/connexion?next=%2Fparametres" isStandalone>
        {t('profile.links.signIn')}
      </Link>
    );
  }
  if (me.isPending) return <LoadingState />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  return (
    <VStack gap={5}>
      <Text as="p" type="supporting">
        {t('profile.links.warning')}
      </Text>
      <LinkForm kind={github} profile={me.data.profile} />
      <LinkForm kind={portfolio} profile={me.data.profile} />
    </VStack>
  );
}
