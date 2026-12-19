import type { components } from '../../api/schema';
import { parseView, type ListView } from '../../components/useListView';

type ProjectStage = components['schemas']['ProjectStage'];
type ProjectSort = components['schemas']['ProjectSort'];

/** The project stages the `stage` filter accepts; anything else in the URL is dropped. */
export const projectStages = [
  'idea',
  'prototype',
  'active',
  'maintained',
] as const satisfies readonly ProjectStage[];

/** The first sort is the API default: it is never written in the address. */
export const projectSorts = [
  'updated',
  'created',
  'needs',
] as const satisfies readonly ProjectSort[];

/** The shape of a tag slug in the contract (`TagSlug`). */
const SLUG = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;

/** Build filters kept in the URL (shareable, back-button friendly). No personal data. */
export interface BuildSearch {
  q?: string;
  /** "Has open needs" (listProjects `open_needs`). */
  open?: true;
  stage?: ProjectStage;
  country?: string;
  /** A skill an open need asks for, as a tag slug. */
  skill?: string;
  /** A technology of the project, as a tag slug. */
  technology?: string;
  /** Absent means « updated », the default. */
  sort?: Exclude<ProjectSort, 'updated'>;
  /** Cards or list; absent means the browser's remembered choice, then cards. Not a filter. */
  view?: ListView;
}

/**
 * Normalises the raw URL query into `BuildSearch`. Invalid values are dropped, never rejected, so a hand-edited URL
 * still loads. `q` is trimmed and cut to 200 characters, `open` accepts `true` or "true", `country` must be two
 * capital letters, `skill` and `technology` a tag slug, and `sort` keeps only the non-default orders.
 */
export function validateBuildSearch(raw: Record<string, unknown>): BuildSearch {
  const out: BuildSearch = {};
  if (typeof raw.q === 'string' && raw.q.trim()) out.q = raw.q.trim().slice(0, 200);
  if (raw.open === true || raw.open === 'true') out.open = true;
  const stage = projectStages.find((candidate) => candidate === raw.stage);
  if (stage) out.stage = stage;
  if (typeof raw.country === 'string' && /^[A-Z]{2}$/.test(raw.country)) out.country = raw.country;
  if (typeof raw.skill === 'string' && SLUG.test(raw.skill)) out.skill = raw.skill;
  if (typeof raw.technology === 'string' && SLUG.test(raw.technology)) {
    out.technology = raw.technology;
  }
  if (raw.sort === 'created' || raw.sort === 'needs') out.sort = raw.sort;
  const view = parseView(raw.view);
  if (view) out.view = view;
  return out;
}

/** The pages of a project beside its presentation. */
export const projectTabs = ['needs', 'channels', 'team'] as const;

/** The open page of a project and, on the channels page, the open channel. Kept in the URL so it can be shared. */
export interface ProjectSearch {
  tab?: (typeof projectTabs)[number];
  channel?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Drops what is not a known page or a channel id, so a hand-written address never reaches the API as is. */
export function validateProjectSearch(raw: Record<string, unknown>): ProjectSearch {
  const tab = projectTabs.find((candidate) => candidate === raw.tab);
  if (!tab) return {};
  if (tab === 'channels' && typeof raw.channel === 'string' && UUID.test(raw.channel)) {
    return { tab, channel: raw.channel };
  }
  return { tab };
}
