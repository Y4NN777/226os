import { Switch } from '@astryxdesign/core/Switch';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { useI18n } from '../../i18n/I18nProvider';
import { FailureNotice } from '../identity/notices';
import { SettingRow, SettingRows } from '../settings/SettingRow';
import { useNotificationSettings, useSetNotification, type NotificationKind } from './queries';

/** The kinds, what concerns one's own things first. */
const kinds = [
  'answer',
  'answer_accepted',
  'application_received',
  'application_accepted',
  'project_message',
  'followed_need',
] as const satisfies readonly NotificationKind[];

/** One switch per kind of notification. Each is saved as it is turned. */
export function NotificationChoices() {
  const { t } = useI18n();
  const settings = useNotificationSettings();
  const change = useSetNotification();
  if (settings.isPending) return <LoadingState rows={6} />;
  if (settings.isError) {
    return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
  }
  return (
    <>
      {change.isError ? <FailureNotice error={change.error} /> : null}
      <SettingRows>
        {kinds.map((kind) => (
          <SettingRow
            key={kind}
            label={t(`notice.set.${kind}`)}
            control={
              <Switch
                label={t(`notice.set.${kind}`)}
                isLabelHidden
                value={settings.data[kind]}
                isLoading={change.isPending && change.variables.kind === kind}
                onChange={(on) => {
                  change.mutate({ kind, on });
                }}
              />
            }
          />
        ))}
      </SettingRows>
    </>
  );
}
