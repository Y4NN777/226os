import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { SparklesIcon } from '../../components/icons';
import { useI18n } from '../../i18n/I18nProvider';
import { useAssistant } from './AssistantProvider';

/**
 * Published code: shown as text, never executed, with copy and « Expliquer ce code ». `title` names a file; a taller one
 * than `maxHeight` scrolls inside its block.
 */
export function CodeSample({
  code,
  language,
  title,
  maxHeight,
}: {
  code: string;
  language?: string;
  title?: string;
  maxHeight?: number;
}) {
  const { t } = useI18n();
  const { open } = useAssistant();
  return (
    <CodeBlock
      code={code}
      {...(language ? { language } : {})}
      {...(title ? { title, hasLanguageLabel: false } : {})}
      {...(maxHeight ? { maxHeight } : {})}
      hasCopyButton
      isWrapped={false}
      width="100%"
      endContent={
        <IconButton
          size="sm"
          variant="ghost"
          label={t('assistant.explain')}
          icon={<Icon icon={SparklesIcon} size="sm" />}
          onClick={() => {
            open(`${t('assistant.explain')}\n\n${code}`);
          }}
        />
      }
    />
  );
}

/** For `components` of the Astryx Markdown renderer. */
export const codeParts = { code: CodeSample };
