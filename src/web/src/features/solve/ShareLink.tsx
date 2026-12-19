import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { useState } from 'react';
import { LinkIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';

/** Copies the address of the page, and says so in words to everyone. */
export function ShareLink() {
  const { t } = useI18n();
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        globalThis.location.origin + globalThis.location.pathname,
      );
      setState('done');
    } catch {
      setState('failed');
    }
  };
  return (
    <>
      <Button
        variant="ghost"
        label={t('solve.share')}
        icon={<Icon icon={LinkIcon} />}
        onClick={() => void copy()}
      />
      <span role="status">{state === 'idle' ? '' : t(`solve.share.${state}`)}</span>
    </>
  );
}
