import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { useNavigate } from '@tanstack/react-router';
import { useSession } from '../../app/session';
import { EmptyState } from '../../components/EmptyState';
import { ErrorState } from '../../components/ErrorState';
import { LoadingState } from '../../components/LoadingState';
import { Trail } from '../../components/Trail';
import { useI18n } from '../../i18n/I18nProvider';
import { signInHref } from '../solve/signIn';
import { References } from './References';
import { NewSetupForm } from './SetupForm';
import './setups.css';

/**
 * `connect/partager`: a member tells how they work. A visitor and a member whose address is not confirmed are told what
 * to do first; the known bases stay useful to everybody.
 */
export function WriteSetupPage() {
  const { t } = useI18n();
  const session = useSession();
  const navigate = useNavigate();
  if (session.isPending) return <LoadingState />;
  if (session.isError)
    return <ErrorState error={session.error} onRetry={() => void session.refetch()} />;
  const { user } = session.data;
  return (
    <div className="ui-page setups-page">
      <Trail
        steps={[
          { label: t('connect.title'), href: '/connect' },
          ...(user
            ? [{ label: t('setups.write.profile'), href: `/profils/${user.username}` }]
            : []),
        ]}
      />
      <div className="setups-head">
        <Heading level={1}>{t('setups.write.title')}</Heading>
        <p>{t('setups.write.lead')}</p>
      </div>
      {!user ? (
        <EmptyState
          title={t('setups.signIn')}
          actions={
            <Button
              variant="primary"
              label={t('account.signIn')}
              href={signInHref('/connect/partager')}
            />
          }
        />
      ) : user.email_verified ? (
        <NewSetupForm
          onDone={(setupId) => {
            void navigate({ to: '/connect/facons/$setupId', params: { setupId } });
          }}
        />
      ) : (
        <EmptyState
          title={t('setups.verify')}
          description={t('setups.verify.body')}
          actions={
            <Button variant="primary" label={t('setups.verify.action')} href="/verifier-email" />
          }
        />
      )}
      <References />
    </div>
  );
}
