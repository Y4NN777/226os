import { memberSession, mockApi, type Routes } from '../../test/api';
import { jsonResponse } from '../../test/render';
import type { Pieces, Setup, SetupSummary } from './types';

/** The id behind `setup`. */
export const setupId = '7a1c2a34-0000-4000-8000-000000000001';

const noPieces: Pieces = { agents: 0, skills: 0, rules: 0, hooks: 0, mcp: 0, commands: 0 };

/** A setup as a list returns it, by `kofi`. */
export function summary(over: Partial<SetupSummary> = {}): SetupSummary {
  return {
    id: setupId,
    title: 'Un agent relit, une personne décide',
    summary: 'Chaque changement passe par deux lectures avant de partir.',
    author: {
      id: '6f1c2a34-0000-4000-8000-000000000002',
      username: 'kofi',
      display_name: 'kofi',
    },
    professions: ['data', 'ai'],
    tools: ['Claude Code', 'Jupyter'],
    pieces: { ...noPieces, agents: 2, skills: 1 },
    source: 'files',
    github_url: null,
    created_at: '2026-12-18T10:00:00Z',
    ...over,
  };
}

/** A whole setup, by `kofi`, with three files. */
export function setup(over: Partial<Setup> = {}): Setup {
  return {
    ...summary(),
    steps: ['Je décris la tâche', 'Je relis'],
    lesson: 'Un agent qui travaille des heures manque de mémoire.',
    files: [
      { path: 'agents/qa.md', kind: 'agents', content: '<img src=x onerror=alert(1)> **QA**' },
      { path: 'agents/lead.md', kind: 'agents', content: 'Lead' },
      { path: 'skills/review/SKILL.md', kind: 'skills', content: 'Review' },
    ],
    file_count: 3,
    ...over,
  };
}

/** An answer of the list operation. */
export function page(items: SetupSummary[], next: string | null = null) {
  return jsonResponse({ items, next_cursor: next });
}

/** The API for a signed-in member, `awa`, with a confirmed address. */
export function member(routes: Routes = {}) {
  return mockApi({ 'GET /auth/session': () => jsonResponse(memberSession), ...routes });
}
