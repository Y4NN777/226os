import type { MessageKey } from '../../i18n/messages';

/** The contract's github_url pattern (api/openapi.yaml, ProjectCreate). */
const GITHUB_RE = /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;
const TAG_RE = /^[a-z0-9][a-z0-9.+#-]{0,31}$/;

/*
 * Limits mirrored from api/openapi.yaml (ProjectCreate and NeedCreate): description 1000, technologies 15, need
 * title 3 to 150, need description 1 to 2000, need skills 1 to 10. The server stays the authority; these only
 * give the form an early, translated error. Lengths count code points.
 */
/** Most characters in the description of a project. */
export const DESCRIPTION_MAX = 1000;
/** Most technologies on a project. */
export const TECHNOLOGIES_MAX = 15;
/** Most skills on a need. */
export const NEED_SKILLS_MAX = 10;
/** Fewest characters in the title of a need. */
export const NEED_TITLE_MIN = 3;
/** Most characters in the title of a need. */
export const NEED_TITLE_MAX = 150;
/** Most characters in the description of a need. */
export const NEED_DESCRIPTION_MAX = 2000;
/** Most characters in the message that offers help. */
export const MESSAGE_MAX = 2000;

const length = (value: string) => Array.from(value).length;

/** "Go, mobile-money" becomes ["go", "mobile-money"]: lowercase, trimmed, no duplicates. */
export function parseTags(value: string): string[] {
  const tags = value
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(tags)];
}

/** The repository in a GitHub address, which names the project; empty until the address is whole. */
export function repositoryName(value: string): string {
  if (checkGithubUrl(value)) return '';
  return (value.trim().split('/').at(-1) ?? '').replace(/\.git$/, '');
}

/** Returns the error key unless the trimmed URL is at most 200 characters and an https github.com owner/repo. */
export function checkGithubUrl(value: string): MessageKey | undefined {
  const url = value.trim();
  return url.length <= 200 && GITHUB_RE.test(url) ? undefined : 'build.err.github';
}

/** Returns the error key when the trimmed description exceeds `DESCRIPTION_MAX`; empty is allowed. */
export function checkDescription(value: string): MessageKey | undefined {
  return length(value.trim()) > DESCRIPTION_MAX ? 'build.err.description' : undefined;
}

/** Optional: an empty list is fine for a project. */
export function checkTechnologies(value: string): MessageKey | undefined {
  const tags = parseTags(value);
  return tags.length <= TECHNOLOGIES_MAX && tags.every((tag) => TAG_RE.test(tag))
    ? undefined
    : 'build.err.technologies';
}

/** The contract's LicenseSpdx pattern. Optional: an empty field clears the licence. */
export function checkLicense(value: string): MessageKey | undefined {
  const id = value.trim();
  return id === '' || /^[A-Za-z0-9.+-]{1,64}$/.test(id) ? undefined : 'build.err.license';
}

/** Returns the error key when the trimmed need title is outside `NEED_TITLE_MIN` to `NEED_TITLE_MAX`. */
export function checkNeedTitle(value: string): MessageKey | undefined {
  const size = length(value.trim());
  return size < NEED_TITLE_MIN || size > NEED_TITLE_MAX ? 'project.err.needTitle' : undefined;
}

/** Returns the error key when the trimmed need description is empty or over `NEED_DESCRIPTION_MAX`. */
export function checkNeedDescription(value: string): MessageKey | undefined {
  const size = length(value.trim());
  return size < 1 || size > NEED_DESCRIPTION_MAX ? 'project.err.needDescription' : undefined;
}

/** Returns the error key unless there are 1 to `NEED_SKILLS_MAX` distinct skills matching the tag pattern. */
export function checkNeedSkills(value: string): MessageKey | undefined {
  const tags = parseTags(value);
  const ok =
    tags.length >= 1 && tags.length <= NEED_SKILLS_MAX && tags.every((t) => TAG_RE.test(t));
  return ok ? undefined : 'project.err.needSkills';
}

/** Returns the error key when the trimmed application message is empty or over `MESSAGE_MAX`. */
export function checkApplicationMessage(value: string): MessageKey | undefined {
  const size = length(value.trim());
  return size < 1 || size > MESSAGE_MAX ? 'project.err.message' : undefined;
}
