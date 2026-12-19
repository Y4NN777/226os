import { lazy, Suspense, useRef } from 'react';
import { useSession } from '../../app/session';
import { Djeli } from '../../components/Djeli';
import { LoadBoundary } from '../../components/LoadBoundary';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from './AssistantProvider';
import { useFreeSpot } from './useFreeSpot';
import './assistant.css';

// Loaded when it is first opened.
const AssistantDock = lazy(() => import('./AssistantDock'));

/** The round button at the bottom right. The panel takes its place while it is open. */
export function AssistantButton({ onPress }: { onPress?: () => void }) {
  const { isOpen, open } = useAssistant();
  return isOpen ? null : <RoundButton onPress={onPress ?? open} />;
}

function RoundButton({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  const button = useRef<HTMLButtonElement>(null);
  useFreeSpot(button);
  return (
    <button
      ref={button}
      type="button"
      className="djeli-button"
      aria-label={t('assistant.open')}
      onClick={() => {
        onPress();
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
