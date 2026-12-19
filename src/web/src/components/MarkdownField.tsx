import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useI18n } from '../i18n/I18nProvider';
import { guessLanguage, isInsideFence, looksLikeCode } from './codeGuess';
import { BoldIcon, BracesIcon, CodeIcon, ListIcon } from './icons';

const tools = [
  { kind: 'bold', icon: BoldIcon },
  { kind: 'code', icon: CodeIcon },
  { kind: 'list', icon: ListIcon },
  { kind: 'block', icon: BracesIcon },
] as const;

/**
 * The one editor for Markdown text: questions, answers and articles. It stays a plain text field
 * with the marks written for the author; the preview uses the renderer of the published page.
 */
export function MarkdownField({
  label,
  description,
  rows,
  value,
  htmlName,
  headingLevelStart = 3,
  status,
  onChange,
  onBlur,
}: {
  label: string;
  description?: string;
  rows: number;
  value: string;
  htmlName?: string;
  /** The level of "#" on the published page. */
  headingLevelStart?: 1 | 2 | 3;
  status?: { type: 'error'; message: string };
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  const { t } = useI18n();
  const area = useRef<HTMLTextAreaElement>(null);
  const [wantsPreview, setPreview] = useState(false);
  // An error is read on the text it is about.
  const isPreview = wantsPreview && !status;

  /** Replaces the selection with `text` and selects `length` characters from `offset` in it. */
  const insert = (text: string, offset = text.length, length = 0) => {
    const field = area.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    flushSync(() => {
      onChange(value.slice(0, start) + text + value.slice(end));
    });
    field.focus();
    field.setSelectionRange(start + offset, start + offset + length);
  };
  const selected = () => {
    const field = area.current;
    return field ? value.slice(field.selectionStart, field.selectionEnd) : '';
  };
  const wrap = (mark: string) => {
    const text = selected();
    insert(`${mark}${text}${mark}`, mark.length, text.length);
  };
  /** A fenced block starts on its own line. */
  const fence = (code: string, language = '') => {
    const before = value.slice(0, area.current?.selectionStart ?? 0);
    const lead = before === '' || before.endsWith('\n') ? '' : '\n';
    const open = `${lead}\`\`\`${language}\n`;
    const text = `${open}${code}\n\`\`\`\n`;
    insert(text, code ? text.length : open.length);
  };

  const format = (kind: (typeof tools)[number]['kind']) => {
    if (kind === 'bold') wrap('**');
    else if (kind === 'code') wrap('`');
    else if (kind === 'block') fence(selected());
    else insert(selected().replace(/^/gm, '- '));
  };

  return (
    <div className="ui-editor">
      {isPreview ? (
        <>
          <span className="ui-editor-label">{label}</span>
          <section
            className="ui-editor-preview"
            aria-label={t('editor.preview.label', { field: label })}
          >
            {value.trim() ? (
              <Markdown headingLevelStart={headingLevelStart} contentWidth="100%">
                {value}
              </Markdown>
            ) : (
              <Text as="p" color="secondary">
                {t('editor.preview.empty')}
              </Text>
            )}
          </section>
        </>
      ) : (
        <TextArea
          ref={area}
          label={label}
          rows={rows}
          width="100%"
          value={value}
          onChange={onChange}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text');
            if (!looksLikeCode(text)) return;
            if (isInsideFence(value, event.currentTarget.selectionStart)) return;
            event.preventDefault();
            fence(text.replace(/^\n+|\s+$/g, ''), guessLanguage(text));
          }}
          {...(description ? { description } : {})}
          {...(htmlName ? { htmlName } : {})}
          {...(status ? { status } : {})}
          {...(onBlur ? { onBlur } : {})}
        />
      )}
      <div className="ui-editor-bar" role="group" aria-label={t('editor.tools')}>
        {isPreview
          ? null
          : tools.map((tool) => (
              <IconButton
                key={tool.kind}
                size="sm"
                variant="ghost"
                label={t(`editor.${tool.kind}`)}
                icon={<Icon icon={tool.icon} size="sm" />}
                // Keeps the caret, and the field's own blur check, out of a formatting click.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onClick={() => {
                  format(tool.kind);
                }}
              />
            ))}
        <span className="ui-editor-mode">
          <Button
            size="sm"
            variant="ghost"
            label={t(isPreview ? 'editor.write' : 'editor.preview')}
            onClick={() => {
              flushSync(() => {
                setPreview(!isPreview);
              });
              area.current?.focus();
            }}
          />
        </span>
      </div>
    </div>
  );
}
