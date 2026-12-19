import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { useState } from 'react';
import { DownloadIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { saveAll } from './download';
import type { Setup } from './types';

/** « Tout télécharger »: the zip is written in the browser. Says when it is ready, and how many files it leaves out. */
export function ZipButton({
  setup,
  variant = 'secondary',
}: {
  setup: Setup;
  variant?: 'primary' | 'secondary';
}) {
  const { t } = useI18n();
  const [left, setLeft] = useState<number>();
  return (
    <span className="setups-zip">
      <span className="setups-note" role="status">
        {left === undefined
          ? ''
          : t(left > 0 ? 'setups.files.zip.left' : 'setups.files.zip.done', { n: left })}
      </span>
      <Button
        variant={variant}
        label={t('setups.files.zip')}
        icon={<Icon icon={DownloadIcon} />}
        onClick={() => {
          setLeft(saveAll(setup.title, setup.files));
        }}
      />
    </span>
  );
}
