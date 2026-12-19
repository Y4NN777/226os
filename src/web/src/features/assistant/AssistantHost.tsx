import { lazy, Suspense } from 'react';
import { useSession } from '../../app/session';
import { Djeli } from '../../components/Djeli';
import { LoadBoundary } from '../../components/LoadBoundary';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from './AssistantProvider';
import './assistant.css';

// Loaded when it is first opened.
const AssistantDock = lazy(() => import('./AssistantDock'));

/** The round button at the bottom right. The panel takes its place while it is open. */
export function AssistantButton({ onPress }: { onPress?: () => void }) {
  const { t } = useI18n();
  const { isOpen, open } = useAssistant();
  if (isOpen) return null;
  return (
    <button
      type="button"
      className="djeli-button"
      aria-label={t('assistant.open')}
      onClick={() => {
        if (onPress) onPress();
        else open();
      }}
    >
      <Djeli />
    </button>
  );
}

/** The panel when it is open; keyed by member, so one account never sees another's questions. */
export function AssistantPanel() {
  const { isOpen, close } = useAssistant();
  const session = useSession();
  return isOpen ? (
    <LoadBoundary onClose={close}>
      <Suspense fallback={null}>
        <AssistantDock key={session.data?.user?.id ?? 'visitor'} />
      </Suspense>
    </LoadBoundary>
  ) : null;
}
