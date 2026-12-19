import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { useState } from 'react';
import { ArrowRightIcon, SparklesIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from './AssistantProvider';
import { useUnavailable } from './useUnavailable';
import './assistant.css';

/** One line that opens the assistant with a question ready; hidden while the service is down. */
export function AskAssistant({
  question,
  label,
  hint,
}: {
  question: string;
  label?: string;
  hint?: string;
}) {
  const { t } = useI18n();
  const { open } = useAssistant();
  const { until } = useUnavailable();
  const [now] = useState(() => Date.now());
  if (until > now) return null;
  return (
    <button
      type="button"
      className="ask-assistant"
      onClick={() => {
        open(question);
      }}
    >
      <SparklesIcon />
      <span className="ask-assistant-text">
        <strong>{label ?? t('assistant.ask')}</strong>
        <span>{hint ?? t('assistant.ask.hint')}</span>
      </span>
      <ArrowRightIcon />
    </button>
  );
}

/** The top bar button. */
export function AssistantButton() {
  const { t } = useI18n();
  const { isOpen, open, close } = useAssistant();
  return (
    <IconButton
      variant="ghost"
      label={t(isOpen ? 'assistant.close' : 'assistant.open')}
      aria-expanded={isOpen}
      icon={<Icon icon={SparklesIcon} size="md" />}
      onClick={() => {
        if (isOpen) close();
        else open();
      }}
    />
  );
}
