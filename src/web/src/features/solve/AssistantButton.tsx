import { Button } from '@astryxdesign/core/Button';
import { useState } from 'react';
import { Djeli } from '../../components/Djeli';
import { useAssistant } from '../assistant/AssistantProvider';
import { useUnavailable } from '../assistant/useUnavailable';

/** A quiet button that opens Djéli, with a question ready when there is one; absent while the service is down. */
export function AssistantButton({ label, question }: { label: string; question?: string }) {
  const { open } = useAssistant();
  const { until } = useUnavailable();
  const [now] = useState(() => Date.now());
  if (until > now) return null;
  return (
    <Button
      variant="ghost"
      label={label}
      icon={<Djeli size="mini" />}
      onClick={() => {
        open(question);
      }}
    />
  );
}
