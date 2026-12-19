import type { components } from '../../api/schema';
import { linkTypes, isValidLinkId, TITLE_MAX, type LinkType } from './validate';

type QuestionState = components['schemas']['QuestionState'];

/** The derived solve states the `state` filter accepts; anything else in the URL is dropped. */
export const questionStates = [
  'open',
  'answered',
  'resolved',
] as const satisfies readonly QuestionState[];

/** Solve filters kept in the URL (shareable, back-button friendly), plus an optional pre-filled link. */
export interface SolveSearch {
  q?: string;
  tag?: string;
  /** The derived solve state the list is filtered on (listQuestions `state`). */
  state?: QuestionState;
  /** "article:<uuid>": the content a question is about, set by the page that links here. */
  link?: string;
  /** The title of a question to ask, from a search that found nothing. */
  title?: string;
  /** Absent means « new », the default order. */
  sort?: 'votes' | 'unanswered';
}

const TAG_RE = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;

/** "article:<uuid>" becomes a typed link; anything else (type, id, shape) is dropped. */
export function parseLink(value: string | undefined): { type: LinkType; id: string } | undefined {
  const [type, id, ...rest] = (value ?? '').split(':');
  if (rest.length > 0 || type === undefined || id === undefined) return undefined;
  const known = linkTypes.find((candidate) => candidate === type);
  return known && isValidLinkId(id) ? { type: known, id: id.toLowerCase() } : undefined;
}

/**
 * Normalises the raw URL query into `SolveSearch`. Unknown keys and invalid values are dropped, never rejected, so
 * a hand-edited URL still loads. `q` is trimmed and cut to 200 characters, `title` to `TITLE_MAX` code points,
 * `link` lowercased and kept only if `parseLink` accepts it. `sort` absent means the default order.
 */
export function validateSolveSearch(raw: Record<string, unknown>): SolveSearch {
  const out: SolveSearch = {};
  if (typeof raw.q === 'string' && raw.q.trim()) out.q = raw.q.trim().slice(0, 200);
  if (typeof raw.tag === 'string' && TAG_RE.test(raw.tag)) out.tag = raw.tag;
  const state = questionStates.find((candidate) => candidate === raw.state);
  if (state) out.state = state;
  if (raw.sort === 'votes' || raw.sort === 'unanswered') out.sort = raw.sort;
  if (typeof raw.link === 'string' && parseLink(raw.link)) out.link = raw.link.toLowerCase();
  if (typeof raw.title === 'string' && raw.title.trim()) {
    out.title = Array.from(raw.title.trim()).slice(0, TITLE_MAX).join('');
  }
  return out;
}
