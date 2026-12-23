import { Button } from '@astryxdesign/core/Button';
import { useSession } from '../../app/session';
import { useI18n } from '../../i18n/I18nProvider';
import { FailureNotice } from '../identity/notices';
import { useFollowState, useSetFollow, type FollowTarget } from './queries';

/**
 * Follows a project or a person, or stops. The caller shows it to a signed-in member, on something that is not theirs;
 * the server checks both. Nothing is drawn until the state is known, so the label never changes under the pointer.
 */
export function FollowButton({ target }: { target: FollowTarget }) {
  const { t } = useI18n();
  const state = useFollowState(target, true);
  const change = useSetFollow(target);
  if (!state.data) return null;
  const { following } = state.data;
  return (
    <>
      <Button
        variant="secondary"
        label={t(following ? 'follow.stop' : 'follow.start')}
        isLoading={change.isPending}
        onClick={() => {
          change.mutate(!following);
        }}
      />
      {change.isError ? <FailureNotice error={change.error} /> : null}
    </>
  );
}

/** How many members follow a project, for a member. Nothing when nobody does. */
export function FollowerCount({ projectId }: { projectId: string }) {
  const { t } = useI18n();
  const session = useSession();
  const isMember = session.data?.authenticated ?? false;
  const state = useFollowState({ kind: 'project', ref: projectId }, isMember);
  const count = state.data?.followers ?? 0;
  if (count === 0) return null;
  return <span>{count === 1 ? t('follow.count.one') : t('follow.count.many', { count })}</span>;
}
