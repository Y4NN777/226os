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
import { useI18n } from '../../i18n/I18nProvider';
import { DateText } from '../build/present';
import './collab.css';
import { useMembers, useRemoveMember, useSetListed, type ProjectMember } from './queries';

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
  const name = leaving?.member.display_name ?? '';
  return (
    <>
      {setListed.isError ? <ErrorState error={setListed.error} /> : null}
      {remove.isError ? <ErrorState error={remove.error} /> : null}
      <ul className="collab-team">
        {query.data.items.map((item) => {
          const own = item.member.id === userId && item.role === 'member';
          return (
            <li key={item.member.id} className="collab-person">
              <Avatar name={item.member.display_name} />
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
                {own ? (
                  <Switch
                    label={t('collab.team.listed')}
                    description={t('collab.team.listed.hint')}
                    value={item.listed}
                    isLoading={setListed.isPending}
                    onChange={(listed) => {
                      setListed.mutate(listed);
                    }}
                  />
                ) : null}
              </div>
              {own || (isOwner && item.role === 'member') ? (
                <Button
                  variant="ghost"
                  label={
                    own
                      ? t('collab.team.leave')
                      : t('collab.team.remove', { name: item.member.display_name })
                  }
                  onClick={() => {
                    setLeaving(item);
                  }}
                />
              ) : null}
            </li>
          );
        })}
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
