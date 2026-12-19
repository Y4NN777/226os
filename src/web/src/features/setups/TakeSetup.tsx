import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { useState } from 'react';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { ZipButton } from './ZipButton';
import { repositoryOf } from './github';
import type { Setup } from './types';

/** What can be taken from a setup: a command to get the repository, its files, or one text to copy. */
function takeOf(setup: Setup) {
  const repository = setup.github_url ? repositoryOf(setup.github_url) : null;
  if (repository) {
    return { key: 'setups.take.repository', code: `git clone ${repository.cloneUrl}` } as const;
  }
  if (setup.files.length > 1) return { key: 'setups.take.files' } as const;
  const steps = setup.steps.map((step, index) => `${String(index + 1)}. ${step}`).join('\n');
  return { key: 'setups.take.text', code: setup.files[0]?.content ?? steps } as const;
}

/** « Reprendre »: a warning first, then what to copy or download. Nothing is run or installed from here. */
export function TakeSetup({ setup }: { setup: Setup }) {
  const { t } = useI18n();
  const [isOpen, setOpen] = useState(false);
  const take = takeOf(setup);
  const close = () => {
    setOpen(false);
  };
  return (
    <Section title={t('setups.take')} isPanel>
      <p className="setups-note">{t('setups.take.body')}</p>
      <div>
        <Button
          variant="primary"
          label={t('setups.take.action')}
          onClick={() => {
            setOpen(true);
          }}
        />
      </div>
      <Dialog
        isOpen={isOpen}
        onOpenChange={close}
        purpose="info"
        width={560}
        aria-label={t('setups.take.action')}
      >
        {isOpen ? (
          <div className="setups-dialog">
            <Heading level={2}>{t('setups.take.action')}</Heading>
            <p>{t(take.key)}</p>
            {'code' in take ? (
              <CodeBlock
                code={take.code}
                language="plaintext"
                hasLanguageLabel={false}
                hasCopyButton
                isWrapped
                maxHeight={240}
                width="100%"
              />
            ) : null}
            <div className="setups-actions">
              <Button variant="ghost" label={t('setups.take.close')} onClick={close} />
              {'code' in take ? null : <ZipButton setup={setup} variant="primary" />}
            </div>
          </div>
        ) : null}
      </Dialog>
    </Section>
  );
}
