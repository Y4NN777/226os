import { ApiError } from '../../api/http';
import type { MessageKey } from '../../i18n/messages';
import { violationName } from '../identity/violations';
import { cleanGithubUrl, repositoryOf } from './github';
import type { ImportResult } from './readImport';
import { looksSecret } from './secret';
import type { Cover } from '../landing/weave';
import type { Setup, SetupCreate, SetupSource, SetupUpdate } from './types';
import type { TradeId } from '../home/trades';

/** What the form holds. The three sources keep their own value, so that changing the choice loses nothing. */
export interface SetupDraft {
  source: SetupSource;
  url: string;
  imported: ImportResult | null;
  text: string;
  title: string;
  summary: string;
  tools: string[];
  professions: TradeId[];
  /** One step per line. */
  steps: string;
  lesson: string;
  cover: Cover | null;
}

/** A field that can show an error. */
export type SetupField = Exclude<keyof SetupDraft, 'source' | 'imported' | 'cover'> | 'files';
/** The message of each field that has a problem. */
export type SetupErrors = Partial<Record<SetupField, MessageKey>>;

const size = (value: string) => Array.from(value.trim()).length;

/** The steps of the text area: one per line, without the empty ones. */
export function stepsOf(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/** What is sent for a draft: only the fields of the chosen source, and no empty optional one. */
export function toCreate(draft: SetupDraft): SetupCreate {
  const steps = stepsOf(draft.steps);
  const lesson = draft.lesson.trim();
  const text = draft.text.trim();
  const files = draft.imported?.kept.map(({ path, content }) => ({ path, content })) ?? [];
  return {
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    professions: draft.professions,
    tools: draft.tools,
    source: draft.source,
    ...(steps.length > 0 ? { steps } : {}),
    ...(lesson ? { lesson } : {}),
    ...(draft.source === 'github' ? { github_url: cleanGithubUrl(draft.url) } : {}),
    ...(draft.source === 'files' ? { files } : {}),
    ...(draft.source === 'text' && text ? { text } : {}),
    ...(draft.cover ? { cover: draft.cover } : {}),
  };
}

/** The draft of a published setup. Its files are not read again: they stay until others are chosen. */
export function toDraft(setup: Setup): SetupDraft {
  return {
    source: setup.source,
    url: setup.github_url ?? '',
    imported: null,
    text: setup.source === 'text' ? (setup.files[0]?.content ?? '') : '',
    title: setup.title,
    summary: setup.summary,
    tools: setup.tools,
    professions: setup.professions,
    steps: setup.steps.join('\n'),
    lesson: setup.lesson ?? '',
    cover: setup.cover ?? null,
  };
}

/** Whether the published files stay: the source is the same, and no folder or zip was chosen since. */
export function keepsFiles(draft: SetupDraft, published: Setup | undefined): boolean {
  return published?.source === 'files' && draft.source === 'files' && draft.imported === null;
}

/** What is sent to change a setup: every field of the form, and its files or its text only when they changed. */
export function toUpdate(draft: SetupDraft, published: Setup): SetupUpdate {
  const { files, text, ...fields } = toCreate(draft);
  const isOtherText = draft.source !== published.source || draft.text !== toDraft(published).text;
  return {
    ...fields,
    steps: fields.steps ?? [],
    lesson: fields.lesson ?? null,
    cover: draft.cover,
    // The address came with the former source: it goes with it.
    ...(published.source === 'github' && draft.source !== 'github' ? { github_url: null } : {}),
    ...(files && !keepsFiles(draft, published) ? { files } : {}),
    ...(draft.source === 'text' && isOtherText ? { text: text ?? '' } : {}),
  };
}

/** The fields shown for this draft that seem to hold a key or a password. Said while typing, before anything is sent. */
export function secretErrors(draft: SetupDraft): SetupErrors {
  const texts: Partial<Record<SetupField, string>> = {
    title: draft.title,
    summary: draft.summary,
    tools: draft.tools.join('\n'),
    steps: draft.steps,
    lesson: draft.lesson,
    ...(draft.source === 'github' ? { url: draft.url } : {}),
    ...(draft.source === 'text' ? { text: draft.text } : {}),
  };
  const found = Object.entries(texts).filter(([, text]) => looksSecret(text));
  return Object.fromEntries(found.map(([field]) => [field, 'setups.err.secret']));
}

/** Every other problem of a draft, with the limits of the contract. The server has the last word. */
export function checkDraft(draft: SetupDraft, published?: Setup): SetupErrors {
  const errors: SetupErrors = {};
  const steps = stepsOf(draft.steps);
  const within = (value: string, min: number, max: number) =>
    size(value) >= min && size(value) <= max;
  if (draft.source === 'github' && !repositoryOf(draft.url)) errors.url = 'setups.err.url';
  if (draft.source === 'files' && !draft.imported?.kept.length && !keepsFiles(draft, published)) {
    errors.files = 'setups.err.files';
  }
  if (draft.source === 'text') {
    if (size(draft.text) > 6000) errors.text = 'setups.err.textLong';
    else if (!draft.text.trim() && steps.length < 2) errors.text = 'setups.err.text';
  }
  if (!within(draft.title, 12, 90)) errors.title = 'setups.err.title';
  if (!within(draft.summary, 15, 180)) errors.summary = 'setups.err.summary';
  if (draft.tools.length < 1 || draft.tools.length > 4 || draft.tools.some((t) => size(t) > 40)) {
    errors.tools = 'setups.err.tools';
  }
  if (draft.professions.length < 1 || draft.professions.length > 3) {
    errors.professions = 'setups.err.professions';
  }
  if (steps.length > 8 || steps.some((step) => size(step) > 200)) errors.steps = 'setups.err.steps';
  if (size(draft.lesson) > 200) errors.lesson = 'setups.err.lesson';
  return errors;
}

const fieldOfName: Record<string, SetupField> = {
  github_url: 'url',
  title: 'title',
  summary: 'summary',
  tools: 'tools',
  professions: 'professions',
  steps: 'steps',
  lesson: 'lesson',
  text: 'text',
};

/** The message of a field refused by the server although this page accepted it. */
const refusedKey: Partial<Record<SetupField, MessageKey>> = {
  url: 'setups.err.url',
  tools: 'setups.err.tools',
  professions: 'setups.err.professions',
};

/**
 * What a refusal (422) says about each field, and the paths of the files it names. A file is named by its place in the
 * list that was sent (« /files/3/content ») or by its path.
 */
export function serverErrors(
  error: unknown,
  sent: readonly { path: string }[],
): { errors: SetupErrors; refusedPaths: string[] } {
  const errors: SetupErrors = {};
  const refused = new Set<string>();
  if (!(error instanceof ApiError)) return { errors, refusedPaths: [] };
  for (const violation of error.violations) {
    const name = violationName(violation.field);
    const [head = '', second = ''] = name.split('/');
    const field = fieldOfName[head];
    const path = /^\d+$/.test(second)
      ? sent[Number(second)]?.path
      : sent.find((file) => [name, name.replace(/^files\//, '')].includes(file.path))?.path;
    if (field) errors[field] ??= refusedKey[field] ?? 'setups.err.refused';
    else if (head === 'files' || path) {
      errors.files = 'setups.err.files.refusedAll';
      if (path) refused.add(path);
    }
  }
  return { errors, refusedPaths: [...refused] };
}
