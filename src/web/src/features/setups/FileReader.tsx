import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { useMemo, useState, type Ref } from 'react';
import { DownloadIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { saveFile } from './download';
import { COLORED_LENGTH, FileMarkdown, PlainText } from './FileText';
import { readFrontMatter } from './frontMatter';
import { useFileSize } from './fileSize';
import type { SetupFile } from './types';

/** The grammar of each extension; a file of another one is shown without colours. */
const languages: Readonly<Record<string, string>> = {
  json: 'json',
  jsonc: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  sh: 'bash',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  go: 'go',
  rs: 'rust',
};

/** The heading made from the front matter. The keys it does not explain are named, so that none goes unseen. */
function Page({ content }: { content: string }) {
  const { t } = useI18n();
  const { name, description, model, tools, others, body } = useMemo(
    () => readFrontMatter(content),
    [content],
  );
  const used = [
    model && t('setups.file.model', { value: model }),
    tools && t('setups.file.tools', { value: tools }),
  ].filter(Boolean);
  const facts = [
    used.join(' · '),
    others.length > 0 && t('setups.file.others', { value: others.join(', ') }),
  ].filter(Boolean);
  return (
    <>
      {name || description || facts.length > 0 ? (
        <div className="fx-front">
          {name ? <h3>{name}</h3> : null}
          {description ? <p>{description}</p> : null}
          {facts.map((fact) => (
            <p key={String(fact)} className="fx-quiet">
              {fact}
            </p>
          ))}
        </div>
      ) : null}
      <FileMarkdown text={body} />
    </>
  );
}

/** One file: what it is, what can be done with it, and its content. Give it the path as `key`. */
export function FileReader({
  file,
  isRaw,
  onRaw,
  onClose,
  ref,
}: {
  file: SetupFile;
  /** Whether Markdown is shown as plain text. Kept by the caller from one file to the next. */
  isRaw: boolean;
  onRaw: (isRaw: boolean) => void;
  onClose: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const { t } = useI18n();
  const size = useFileSize();
  const [copied, setCopied] = useState<'done' | 'failed'>();
  const { path, content } = file;
  const extension = path.split('.').at(-1)?.toLowerCase() ?? '';
  const isMarkdown = extension === 'md' || extension === 'mdc';
  const language = content.length <= COLORED_LENGTH ? languages[extension] : undefined;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied('done');
    } catch {
      setCopied('failed');
    }
  };
  return (
    <div className="fx-reader" ref={ref}>
      <div className="fx-bar">
        <p className="fx-path">
          {path} <small>{size(content)}</small>{' '}
          <small role="status">{copied ? t(`setups.file.copy.${copied}`) : ''}</small>
        </p>
        {isMarkdown ? (
          <SegmentedControl
            label={t('setups.file.view')}
            value={isRaw ? 'text' : 'preview'}
            onChange={(value) => {
              onRaw(value === 'text');
            }}
          >
            <SegmentedControlItem value="preview" label={t('setups.file.preview')} />
            <SegmentedControlItem value="text" label={t('setups.file.text')} />
          </SegmentedControl>
        ) : null}
        <IconButton
          variant="ghost"
          label={t('setups.file.copy')}
          icon={<Icon icon={copied === 'done' ? 'check' : 'copy'} />}
          onClick={() => void copy()}
        />
        <IconButton
          variant="ghost"
          label={t('setups.file.download')}
          icon={<Icon icon={DownloadIcon} />}
          onClick={() => {
            saveFile(file);
          }}
        />
        <IconButton
          variant="ghost"
          label={t('setups.file.close')}
          icon={<Icon icon="close" />}
          onClick={onClose}
        />
      </div>
      {/* The content scrolls in its own box: the keyboard needs a way in. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="fx-body" role="region" aria-label={path} tabIndex={0}>
        {isMarkdown && !isRaw ? (
          <Page content={content} />
        ) : language ? (
          <CodeBlock
            code={content}
            language={language}
            hasLanguageLabel={false}
            hasCopyButton={false}
            isWrapped
            width="100%"
          />
        ) : (
          <PlainText text={content} />
        )}
      </div>
    </div>
  );
}
