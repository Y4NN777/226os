import type { ReactNode } from 'react';
import {
  chosenCloth,
  motifPaint,
  motifPath,
  subjectsOf,
  weaveBands,
  type Cover,
} from '../features/landing/weave';
import { contentIcons, type ContentKind } from './ContentPill';
import { topicOf, type TopicFamily } from './tagOptions';
import { TopicLogo } from './TopicTag';
import './thumbnail.css';

interface ClothProps {
  name: string;
  subjects: readonly TopicFamily[];
  cover: Cover | null | undefined;
  width: number;
  height: number;
}

/**
 * The cloth of `Weave` with one path per colour and per motif instead of two nodes per strip: a list of fifty rows
 * stays light. The grain of the thread is in the style sheet, so there is no pattern and no id either.
 */
function Cloth({ name, subjects, cover, width, height }: ClothProps) {
  const cloth = chosenCloth(name, subjects, cover);
  const fills = new Map<string, string>();
  const motifs = new Map<string, { d: string; paint: ReturnType<typeof motifPaint> }>();
  const round = (value: number) => Math.round(value * 10) / 10;
  for (const { x, width: w, fill, motif, ink } of weaveBands(cloth.name, cloth.subjects, width)) {
    // A little wider than the strip, so that no light shows between two of them.
    const strip = `M${String(round(x))} 0h${String(round(w + 0.6))}v${String(height)}h${String(-round(w + 0.6))}z`;
    fills.set(fill, (fills.get(fill) ?? '') + strip);
    if (!motif || !ink) continue;
    const half = round(Math.min(w * 0.27, 15));
    const key = `${motif} ${ink} ${String(half)}`;
    const marks = motifs.get(key) ?? { d: '', paint: motifPaint(motif, ink, half) };
    for (let y = half * 1.9; y < height + half; y += half * 3.1) {
      marks.d += motifPath(motif, x + w / 2, y, half);
    }
    motifs.set(key, marks);
  }
  return (
    <svg
      className="thumb-cloth"
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      {[...fills].map(([fill, d]) => (
        <path key={fill} fill={fill} d={d} />
      ))}
      {[...motifs].map(([key, { d, paint }]) => (
        <path key={key} d={d} {...paint} />
      ))}
    </svg>
  );
}

function Mark({ children }: { children: ReactNode }) {
  return <span className="thumb-mark">{children}</span>;
}

interface ContentLook {
  /** The title of the content: the same one always gives the same cloth. */
  name: string;
  /** Its tags: their families colour the cloth. */
  tags?: readonly string[];
  /** The cover its author chose: it replaces the cloth, never the medallion. */
  cover?: Cover | null | undefined;
  /** The kind of content, whose sign is in the medallion. */
  kind: ContentKind;
}

/**
 * The small picture of a content in a list: a cloth woven from its title and subjects, and a medallion with the
 * official logo of its first technology, or the sign of its kind. Decorative: the row says all of it in words.
 */
export function Thumbnail({
  name,
  tags = [],
  cover,
  kind,
  subjects = subjectsOf(tags),
}: ContentLook & {
  /** The families of the cloth, when the content has no tags but its subject is known. */
  subjects?: readonly TopicFamily[];
}) {
  const logo = tags.map((tag) => topicOf(tag)?.logo).find(Boolean);
  const Sign = contentIcons[kind];
  return (
    <span className="thumb" aria-hidden="true">
      <Cloth name={name} subjects={subjects.slice(0, 2)} cover={cover} width={168} height={126} />
      <Mark>{logo ? <TopicLogo name={logo} /> : <Sign />}</Mark>
    </span>
  );
}

/**
 * The large picture of a content, on its card or as a banner at the top of its page. Its medallion always has the
 * sign of the kind: at this size a logo would read as the brand of the page. Decorative, like `Thumbnail`.
 */
export function Illustration({
  name,
  tags = [],
  cover,
  kind,
  isBanner = false,
}: ContentLook & { isBanner?: boolean }) {
  const Sign = contentIcons[kind];
  return (
    <span className={isBanner ? 'thumb-large is-banner' : 'thumb-large'} aria-hidden="true">
      <Cloth
        name={name}
        subjects={subjectsOf(tags).slice(0, 3)}
        cover={cover}
        width={isBanner ? 1200 : 640}
        height={isBanner ? 150 : 360}
      />
      <Mark>
        <Sign />
      </Mark>
    </span>
  );
}
