import { Markdown, type MarkdownComponents } from '@astryxdesign/core/Markdown';
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden';
import { memo, startTransition, useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider';
import { CodeSample } from '../assistant/CodeSample';
import { splitLines, splitMarkdown } from './splitText';

/** Beyond this many characters a code is shown without colours, which cost more than they help. */
export const COLORED_LENGTH = 20_000;

/** A block of Markdown longer than this, such as an endless table, is shown as plain text: drawing it would freeze the page. */
const DRAWN_LENGTH = 24_000;

/** A text as it is, its long lines wrapped. Drawn in parts, so that the browser lays out only those in view. */
export function PlainText({ text }: { text: string }) {
  const parts = useMemo(() => splitLines(text), [text]);
  return (
    <pre className="fx-plain">
      {parts.map((part, index) => (
        <span key={index}>{part}</span>
      ))}
    </pre>
  );
}

/**
 * What the Markdown of a stranger may become. An image is only named: loading it would tell its host who reads the page.
 * A link leaves for the web in a new tab or stays text. A title has no id, which could take the one of the page.
 */
const parts: Partial<MarkdownComponents> = {
  code: function Code({ code, language }) {
    return code.length > COLORED_LENGTH ? (
      <PlainText text={code} />
    ) : (
      <CodeSample code={code} {...(language ? { language } : {})} />
    );
  },
  image: function Image({ alt }) {
    const { t } = useI18n();
    return (
      <span className="fx-image">
        {alt ? t('setups.file.image', { alt }) : t('setups.file.image.none')}
      </span>
    );
  },
  link: function Link({ href, children }) {
    const { t } = useI18n();
    if (!/^https?:\/\//i.test(href)) return <>{children}</>;
    return (
      <a href={href} title={href} target="_blank" rel="noopener noreferrer nofollow ugc">
        {children}
        <VisuallyHidden> {t('shell.newTab')}</VisuallyHidden>
      </a>
    );
  },
  heading: function Title({ level, children }) {
    const Element = `h${String(level)}` as 'h3';
    return <Element>{children}</Element>;
  },
  blockquote: function Quote({ children }) {
    return <blockquote>{children}</blockquote>;
  },
  hr: () => null,
};

/** With more blocks of code than this, they lose their colours and buttons: together they freeze the page when the file is left. */
const CODE_BLOCKS = 100;
const plainParts = {
  ...parts,
  code: ({ code }: { code: string }) => <PlainText text={code} />,
};

const Part = memo(function Part({ text, isDense }: { text: string; isDense: boolean }) {
  if (text.length > DRAWN_LENGTH) return <PlainText text={text} />;
  return (
    <Markdown
      className="fx-part"
      headingLevelStart={3}
      contentWidth="100%"
      components={isDense ? plainParts : parts}
    >
      {text}
    </Markdown>
  );
});

/**
 * Markdown written by a member, read as a page. HTML stays text. A long one shows its beginning at once and the rest
 * follows, one part at a time, so that the page keeps answering. Give it the path of the file as `key`.
 */
export function FileMarkdown({ text }: { text: string }) {
  const all = useMemo(() => splitMarkdown(text), [text]);
  // Two fences for a block.
  const isDense = useMemo(
    () => (text.match(/^\s*(?:`{3}|~{3})/gm)?.length ?? 0) > CODE_BLOCKS * 2,
    [text],
  );
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (count >= all.length) return;
    const next = setTimeout(() => {
      startTransition(() => {
        setCount(count + 1);
      });
    });
    return () => {
      clearTimeout(next);
    };
  }, [count, all.length]);
  return (
    <div className="fx-prose" aria-busy={count < all.length}>
      {all.slice(0, count).map((part, index) => (
        <Part key={index} text={part} isDense={isDense} />
      ))}
    </div>
  );
}
