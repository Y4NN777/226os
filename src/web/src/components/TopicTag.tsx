import { Link } from '@astryxdesign/core/Link';
import type { CSSProperties } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { FAMILY_COLORS, topicLabel, topicOf } from './tagOptions';
import { TECH_LOGOS, type TechLogo } from './techLogos';
import './topicTag.css';

/** The official mark of a technology, drawn as its owner gives it. Decorative: its name is always written beside it. */
export function TopicLogo({ name }: { name: TechLogo }) {
  const logo: { color?: string; path: string; stroke?: number } = TECH_LOGOS[name];
  return (
    <svg className="topic-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d={logo.path}
        {...(logo.stroke
          ? {
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: logo.stroke,
              strokeLinecap: 'round' as const,
            }
          : { fill: logo.color ?? 'currentColor' })}
      />
    </svg>
  );
}

/**
 * A tag, skill or technology by its readable name: the official logo of a technology, or the dot
 * of the subject's family. An identifier nobody described is shown as written, with neither.
 */
export function TopicTag({ id, href }: { id: string; href?: string }) {
  const { locale } = useI18n();
  const topic = topicOf(id);
  const tint = topic
    ? { style: { ['--topic' as string]: FAMILY_COLORS[topic.family] } as CSSProperties }
    : {};
  const content = (
    <>
      {topic?.logo ? (
        <TopicLogo name={topic.logo} />
      ) : topic ? (
        <span className="topic-dot" aria-hidden="true" />
      ) : null}
      {topicLabel(id, locale)}
    </>
  );
  return (
    <span className="topic-tag" {...tint}>
      {href ? <Link href={href}>{content}</Link> : content}
    </span>
  );
}

/** Topics as a list; `hrefFor` makes each one a link, from the stored identifier. */
export function TopicList({
  ids,
  label,
  hrefFor,
}: {
  ids: readonly string[];
  /** Accessible name of the list, when the context does not give one. */
  label?: string;
  hrefFor?: (id: string) => string;
}) {
  return (
    <ul className="topic-list" aria-label={label}>
      {ids.map((id) => (
        <li key={id}>
          <TopicTag id={id} {...(hrefFor ? { href: hrefFor(id) } : {})} />
        </li>
      ))}
    </ul>
  );
}
