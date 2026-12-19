import { Heading } from '@astryxdesign/core/Heading';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useSession } from '../../app/session';
import { ErrorState } from '../../components/ErrorState';
import { useI18n } from '../../i18n/I18nProvider';
import { useSaveProfileField, type MyProfile } from '../profile/queries';
import { audiences, type Audience } from './audiences';
import { useMe } from './useMe';

/** The fields without a form of their own here; GitHub and the portfolio have theirs in « Liens ». */
const fields = ['country', 'languages', 'skills', 'bio'] as const;
type Field = (typeof fields)[number];

/** One field: the choice is saved at once, and shows what the server holds. */
function FieldAudience({ field, profile }: { field: Field; profile: MyProfile }) {
  const { t } = useI18n();
  const save = useSaveProfileField(profile.username);
  const label = t(`profile.field.${field}`);
  // Without an answer from the server, the closed state: never claim that a field is open.
  const stored: Audience = profile.field_visibility[field] ?? 'private';
  const value = save.isPending ? (save.variables.field_visibility?.[field] ?? stored) : stored;
  return (
    <li>
      <div className="settings-audience">
        <span aria-hidden="true">{label}</span>
        <SegmentedControl
          label={label}
          value={value}
          onChange={(next) => {
            const audience = audiences.find((option) => option === next);
            if (audience) save.mutate({ field_visibility: { [field]: audience } });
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
      </div>
      {save.isError ? <ErrorState error={save.error} title="settings.visibility.failed" /> : null}
    </li>
  );
}

/** Who sees the country, the languages, the skills and the presentation, each on its own. */
export function FieldAudiences() {
  const { t } = useI18n();
  const signedIn = useSession().data?.authenticated === true;
  const me = useMe();
  // Loading and failures are already told by the visibility of the whole profile, just above.
  if (!signedIn || !me.data) return null;
  return (
    <VStack gap={3}>
      <VStack gap={1}>
        <Heading level={3}>{t('settings.fields.title')}</Heading>
        <Text as="p" type="supporting">
          {t('settings.fields.hint')}
        </Text>
      </VStack>
      <ul className="settings-audiences">
        {fields.map((field) => (
          <FieldAudience key={field} field={field} profile={me.data.profile} />
        ))}
      </ul>
    </VStack>
  );
}
