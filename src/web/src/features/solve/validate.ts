import type { MessageKey } from '../../i18n/messages';

/*
 * Limits mirrored from api/openapi.yaml (QuestionCreate.title 5 to 200, Markdown 1 to 20000, tags 1 to 5). The
 * server stays the authority; these only give the form an early, translated error. Lengths count code points.
 */
export const TITLE_MIN = 5;
export const TITLE_MAX = 200;
export const BODY_MAX = 20_000;
export const MAX_TAGS = 5;

const TAG_RE = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only the kinds the API accepts as question links (QuestionLinkRef). */
export const linkTypes = ['resource', 'project', 'article'] as const;
/** One of the link kinds above. */
export type LinkType = (typeof linkTypes)[number];

const length = (value: string) => Array.from(value).length;

/** Returns the error message key when the trimmed title is outside `TITLE_MIN` to `TITLE_MAX`, else undefined. */
export function checkTitle(value: string): MessageKey | undefined {
  const size = length(value.trim());
  return size < TITLE_MIN || size > TITLE_MAX ? 'solve.err.title' : undefined;
}

/** Returns the error key when the trimmed body is empty or longer than `BODY_MAX` (the Markdown schema limit). */
export function checkBody(value: string): MessageKey | undefined {
  const size = length(value.trim());
  return size < 1 || size > BODY_MAX ? 'solve.err.body' : undefined;
}

/** Same limits as `checkBody`, reported with the answer message. */
export function checkAnswer(value: string): MessageKey | undefined {
  return checkBody(value) ? 'solve.err.answer' : undefined;
}

/** "Go, webhook" becomes ["go", "webhook"]: lowercase, trimmed, no duplicates. */
export function parseTags(value: string): string[] {
  const tags = value
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(tags)];
}

/** Returns the error key unless there are 1 to `MAX_TAGS` distinct tags that all match the TagSlug pattern. */
export function checkTags(value: string): MessageKey | undefined {
  const tags = parseTags(value);
  const ok = tags.length >= 1 && tags.length <= MAX_TAGS && tags.every((tag) => TAG_RE.test(tag));
  return ok ? undefined : 'solve.err.tags';
}

/** Tells whether the trimmed value is a UUID, the only id shape a question link accepts. */
export function isValidLinkId(value: string): boolean {
  return UUID_RE.test(value.trim());
}
