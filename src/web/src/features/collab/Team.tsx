import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Switch } from '@astryxdesign/core/Switch';
import { useState } from 'react';
import { useSession } from '../../app/session';
import { Avatar } from '../../components/Avatar';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Meta } from '../../components/Meta';
import { PersonLabel } from '../../components/PersonLabel';
import { personName } from '../../components/personName';
import { usePerson } from '../../components/usePerson';
import { useI18n } from '../../i18n/I18nProvider';
import { DateText } from '../build/present';
import './collab.css';
import { useMembers, useRemoveMember, useSetListed, type ProjectMember } from './queries';

/** One person of the team: their part, their own choice to appear, and the way out. */
function TeamRow({
  item,
  isOwn,
  canRemove,
  isSaving,
  onListed,
  onLeave,
}: {
  item: ProjectMember;
  isOwn: boolean;
  canRemove: boolean;
  isSaving: boolean;
  onListed: (listed: boolean) => void;
  onLeave: () => void;
}) {
  const { t } = useI18n();
  const { name } = usePerson(item.member);
  return (
    <li className="collab-person">
      <Avatar name={name} />
      <div className="collab-person-main">
        <PersonLabel person={item.member} />
        <Meta>
          <span className="collab-role">{t(`collab.role.${item.role}`)}</span>
          {item.need_title ? <span>{item.need_title}</span> : null}
          <span>
            {t('collab.team.joined')} <DateText iso={item.joined_at} />
          </span>
          {item.listed ? null : <span>{t('collab.team.hidden')}</span>}
        </Meta>
        {isOwn ? (
          <Switch
            label={t('collab.team.listed')}
            description={t('collab.team.listed.hint')}
            value={item.listed}
            isLoading={isSaving}
            onChange={onListed}
          />
        ) : null}
      </div>
      {isOwn || canRemove ? (
        <Button
          variant="ghost"
          label={isOwn ? t('collab.team.leave') : t('collab.team.remove', { name })}
          onClick={onLeave}
        />
      ) : null}
    </li>
  );
}

/**
 * The team of a project. The server leaves out, for people outside the team, the members who chose
 * not to be listed; a member changes that choice here, and may leave.
 */
export function Team({ projectId, isOwner }: { projectId: string; isOwner: boolean }) {
  const { t } = useI18n();
  const session = useSession();
  const userId = session.data?.user?.id;
  const query = useMembers(projectId);
  const setListed = useSetListed(projectId);
  const remove = useRemoveMember(projectId);
  const [leaving, setLeaving] = useState<ProjectMember | null>(null);
  if (query.isPending) return <LoadingState />;
  if (query.isError) {
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  const isSelf = leaving?.member.id === userId;
  const name = leaving ? personName(leaving.member).name : '';
  return (
    <>
      {setListed.isError ? <ErrorState error={setListed.error} /> : null}
      {remove.isError ? <ErrorState error={remove.error} /> : null}
      <ul className="collab-team">
        {query.data.items.map((item, index) => (
          <TeamRow
            // Every deleted account has the same empty id.
            key={item.member.deleted ? `deleted-${String(index)}` : item.member.id}
            item={item}
            isOwn={item.member.id === userId && item.role === 'member'}
            canRemove={isOwner && item.role === 'member' && !item.member.deleted}
            isSaving={setListed.isPending}
            onListed={(listed) => {
              setListed.mutate(listed);
            }}
            onLeave={() => {
              setLeaving(item);
            }}
          />
        ))}
      </ul>
      <AlertDialog
        isOpen={leaving !== null}
        onOpenChange={() => {
          setLeaving(null);
        }}
        title={isSelf ? t('collab.team.leave.title') : t('collab.team.remove.title', { name })}
        description={t(isSelf ? 'collab.team.leave.body' : 'collab.team.remove.body')}
        cancelLabel={t('collab.cancel')}
        actionLabel={t(isSelf ? 'collab.team.leave' : 'collab.team.remove.action')}
        isActionLoading={remove.isPending}
        onAction={() => {
          if (!leaving) return;
          remove.mutate(leaving.member.username, {
            onSettled: () => {
              setLeaving(null);
            },
          });
        }}
      />
    </>
  );
}
