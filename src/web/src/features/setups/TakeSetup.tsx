import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { useState } from 'react';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { repositoryOf } from './github';
import type { Setup } from './types';

/** What can be taken from a setup: a command to get the repository, or the text to copy. */
function takeOf(setup: Setup) {
  const repository = setup.github_url ? repositoryOf(setup.github_url) : null;
  if (repository) {
    return { key: 'setups.take.repository', code: `git clone ${repository.cloneUrl}` } as const;
  }
  const [first] = setup.files;
  if (first && setup.file_count > 1) {
    return { key: 'setups.take.file', code: first.content, path: first.path } as const;
  }
  const steps = setup.steps.map((step, index) => `${String(index + 1)}. ${step}`).join('\n');
  return { key: 'setups.take.text', code: first?.content ?? steps } as const;
}

/** « Reprendre »: a warning first, then what to copy. Nothing is run or installed from here. */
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
            <p>{t(take.key, { path: 'path' in take ? take.path : '' })}</p>
            <CodeBlock
              code={take.code}
              language="plaintext"
              hasLanguageLabel={false}
              hasCopyButton
              isWrapped
              maxHeight={240}
              width="100%"
            />
            <div className="setups-actions">
              <Button variant="ghost" label={t('setups.take.close')} onClick={close} />
            </div>
          </div>
        ) : null}
      </Dialog>
    </Section>
  );
}
