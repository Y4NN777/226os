import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack } from '@astryxdesign/core/HStack';
import { Link } from '@astryxdesign/core/Link';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import type { ReactNode } from 'react';
import type { components } from '../../api/schema';
import { Djeli } from '../../components/Djeli';
import { isSafeInternalPath } from '../../components/safePath';
import { useI18n } from '../../i18n/I18nProvider';

type AssistantAnswer = components['schemas']['AssistantAnswer'];
type AssistantSource = components['schemas']['AssistantSource'];

/**
 * The server allows limited Markdown and removes links, HTML and foreign addresses. Links and
 * images are refused here too: the sources list is the only way out of an answer.
 */
const answerParts = {
  link: ({ children }: { children: ReactNode }) => <>{children}</>,
  image: ({ alt }: { alt: string }) => <>{alt}</>,
  code: ({ code, language }: { code: string; language?: string }) => (
    <CodeBlock
      code={code}
      {...(language ? { language } : {})}
      hasCopyButton
      isWrapped={false}
      size="sm"
      width="100%"
    />
  ),
};

/** Renders a server-provided Markdown part with the restricted `answerParts`, so it cannot link or load anything. */
function AnswerText({ children }: { children: string }) {
  return (
    <Markdown headingLevelStart={4} contentWidth="100%" components={answerParts}>
      {children}
    </Markdown>
  );
}

/** Links a source only to a safe internal path or an http(s) address (opened as external); else plain text. */
function SourceLink({ source }: { source: AssistantSource }) {
  if (isSafeInternalPath(source.url)) return <Link href={source.url}>{source.title}</Link>;
  if (/^https?:\/\//i.test(source.url)) {
    return (
      <Link href={source.url} isExternalLink>
        {source.title}
      </Link>
    );
  }
  return <Text>{source.title}</Text>;
}

/** Quiet secondary line under a cited source: its publication date, or that it has none. */
function SourceDate({ publishedAt }: { publishedAt: string | null | undefined }) {
  const { t, locale } = useI18n();
  const time = publishedAt ? new Date(publishedAt) : null;
  if (!publishedAt || !time || Number.isNaN(time.getTime())) {
    return (
      <Text as="p" type="supporting">
        {t('assistant.undated')}
      </Text>
    );
  }
  // day-month order in both languages: plain `en` would print "November 2, 2026"
  const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(time);
  const [before = '', after = ''] = t('assistant.published').split('{date}');
  return (
    <Text as="p" type="supporting">
      {before}
      <time dateTime={publishedAt}>{date}</time>
      {after}
    </Text>
  );
}

/** An answer with its checks and dated sources. No vote, accept or solved control (AI-9). */
export function Answer({ answer }: { answer: AssistantAnswer }) {
  const { t, locale } = useI18n();
  const lang = answer.lang === locale ? undefined : answer.lang;
  return (
    <div lang={lang}>
      <VStack gap={3}>
        <AnswerText>{answer.answer}</AnswerText>
        <Heading level={3}>{t('assistant.verify')}</Heading>
        <AnswerText>{answer.how_to_verify}</AnswerText>
        {answer.sources.length > 0 ? (
          <>
            <Heading level={3}>{t('assistant.sources')}</Heading>
            <ol className="assistant-sources">
              {answer.sources.map((source) => (
                <li key={source.id}>
                  <SourceLink source={source} />
                  <SourceDate publishedAt={source.published_at} />
                </li>
              ))}
            </ol>
          </>
        ) : null}
        <Text as="p" type="supporting">
          {t('assistant.generated')}
        </Text>
      </VStack>
    </div>
  );
}

/** Shown when the answer has no source: points to the search results, or to asking the community. */
export function Refusal({ answer, q }: { answer: AssistantAnswer; q: string }) {
  const { t } = useI18n();
  const href =
    answer.search_url && isSafeInternalPath(answer.search_url)
      ? answer.search_url
      : `/recherche?q=${encodeURIComponent(Array.from(q.trim()).slice(0, 100).join(''))}`;
  return (
    <VStack gap={2} hAlign="start">
      <div className="assistant-face">
        <Djeli state="doubt" />
        <Heading level={3}>{t('assistant.nosource.title')}</Heading>
      </div>
      <Text as="p">{t('assistant.nosource.body')}</Text>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Button label={t('assistant.toQuestion')} href="/solve#ask" variant="primary" />
        <Link href={href}>{t('assistant.nosource.link')}</Link>
      </HStack>
    </VStack>
  );
}
