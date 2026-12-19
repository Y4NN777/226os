import type { components } from '../../api/schema';
import { topicCodes, type TopicCode } from './topics';

/**
 * Link kinds an article can carry. The API also names `article` (and once `series`), but it answers
 * 422 for those pairs for now, so they are never offered.
 */
export const linkTypes = ['question', 'resource', 'project'] as const;
/** One of the link kinds an article can carry. */
export type LinkType = (typeof linkTypes)[number];

/** A link of an article being written: the kind and UUID of the content it is about. */
export interface LinkDraft {
  type: LinkType;
  id: string;
}

/** The write page's URL search: only an optional pre-filled link. */
export interface WriteSearch {
  /** "question:<uuid>": the content the article is about, set by the page that links here. */
  link?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "question:<uuid>" becomes a typed link; anything else (kind, id, shape) is dropped. */
export function parseLink(value: string | undefined): LinkDraft | undefined {
  const [type, id, ...rest] = (value ?? '').split(':');
  if (rest.length > 0 || id === undefined) return undefined;
  const known = linkTypes.find((candidate) => candidate === type);
  return known && UUID_RE.test(id) ? { type: known, id: id.toLowerCase() } : undefined;
}

/** Keeps `link` (lowercased) only when `parseLink` accepts it; everything else in the URL is dropped. */
export function validateWriteSearch(raw: Record<string, unknown>): WriteSearch {
  return typeof raw.link === 'string' && parseLink(raw.link)
    ? { link: raw.link.toLowerCase() }
    : {};
}

/**
 * The angles of an article, by their type in the contract. `experiment` is not in it yet: the address
 * keeps it, and `articleFilters` does not send it.
 */
export const learnTypes = ['article', 'tutorial', 'experiment'] as const;
/** One of the angles of the Learn page. */
export type LearnType = (typeof learnTypes)[number];
/** The difficulty levels a shared address can filter on; anything else is dropped. */
export const learnLevels = [
  'beginner',
  'intermediate',
  'advanced',
] as const satisfies readonly components['schemas']['Level'][];
/** One of the difficulty levels the filter accepts. */
export type LearnLevel = (typeof learnLevels)[number];
/** The content languages a shared address can filter on; anything else is dropped. */
export const learnLangs = ['fr', 'en'] as const satisfies readonly components['schemas']['Lang'][];
/** One of the content languages the filter accepts. */
export type LearnLang = (typeof learnLangs)[number];

/** Learn hub filters kept in the URL (shareable, back-button friendly). No personal data. */
export interface LearnSearch {
  type?: LearnType;
  /** Text search, from a shared address only: listLearnArticles has it, listTrainingSeries does not. */
  q?: string;
  topic?: TopicCode;
  level?: LearnLevel;
  lang?: LearnLang;
}

/** Returns the allowed value equal to `raw`, or undefined; narrows an untrusted URL value without a cast. */
function pick<T extends string>(values: readonly T[], raw: unknown): T | undefined {
  return values.find((value) => value === raw);
}

/** Unknown values are dropped. */
export function validateLearnSearch(raw: Record<string, unknown>): LearnSearch {
  const out: LearnSearch = {};
  const type = pick(learnTypes, raw.type);
  if (type) out.type = type;
  const q = typeof raw.q === 'string' ? raw.q.trim().slice(0, 200) : '';
  if (q) out.q = q;
  const topic = pick(topicCodes, raw.topic);
  if (topic) out.topic = topic;
  const level = pick(learnLevels, raw.level);
  if (level) out.level = level;
  const lang = pick(learnLangs, raw.lang);
  if (lang) out.lang = lang;
  return out;
}
