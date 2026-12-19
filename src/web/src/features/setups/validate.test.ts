import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http';
import { checkDraft, secretErrors, serverErrors, toCreate, type SetupDraft } from './validate';

const draft = (over: Partial<SetupDraft> = {}): SetupDraft => ({
  source: 'github',
  url: 'https://github.com/nom/depot/tree/main/skills/',
  imported: null,
  text: '',
  title: 'Un agent relit tout',
  summary: 'Deux lectures avant de partir.',
  tools: ['Cursor'],
  professions: ['data'],
  steps: '',
  lesson: '',
  cover: null,
  ...over,
});
const key = `ghp_${'a1B2'.repeat(6)}`;

describe('a draft of a setup', () => {
  it('accepts a public repository or one of its folders, and nothing else', () => {
    expect(checkDraft(draft())).toEqual({});
    for (const url of [
      '',
      'http://github.com/nom/depot',
      'https://github.com/nom',
      'https://github.com/nom/depot/issues',
      'https://github.com/nom/depot?tab=readme',
      'https://github.com/nom/depot/tree/main/../../x',
      'https://github.com/nom.x/depot',
      'https://github.com.evil.example/nom/depot',
      'https://evil.example/https://github.com/nom/depot',
    ])
      expect(checkDraft(draft({ url })).url, url).toBe('setups.err.url');
  });

  it('asks for a text, unless two steps tell the same thing', () => {
    expect(checkDraft(draft({ source: 'text', steps: 'Une' })).text).toBe('setups.err.text');
    expect(checkDraft(draft({ source: 'text', steps: 'Une\n\n Deux ' }))).toEqual({});
    expect(checkDraft(draft({ source: 'text', text: 'a'.repeat(6001) })).text).toBe(
      'setups.err.textLong',
    );
  });

  it('holds the limits of the contract', () => {
    expect(
      checkDraft(
        draft({
          source: 'files',
          title: 'Court',
          summary: 'Court',
          tools: ['a', 'b', 'c', 'd', 'e'],
          professions: [],
          steps: Array(9).fill('x').join('\n'),
          lesson: 'a'.repeat(201),
        }),
      ),
    ).toEqual({
      files: 'setups.err.files',
      title: 'setups.err.title',
      summary: 'setups.err.summary',
      tools: 'setups.err.tools',
      professions: 'setups.err.professions',
      steps: 'setups.err.steps',
      lesson: 'setups.err.lesson',
    });
  });

  it('finds a key in every text that would be sent, and only there', () => {
    const everywhere = { title: key, summary: key, tools: [key], steps: key, lesson: key };
    expect(Object.keys(secretErrors(draft({ ...everywhere, text: key }))).sort()).toEqual([
      'lesson',
      'steps',
      'summary',
      'title',
      'tools',
    ]);
    expect(secretErrors(draft({ source: 'text', text: `password = "${'x1'.repeat(9)}"` }))).toEqual(
      {
        text: 'setups.err.secret',
      },
    );
  });

  it('sends the chosen source only, without anything the server counts itself', () => {
    const imported = {
      kept: [{ path: 'AGENTS.md', kind: 'rules' as const, content: 'Rules' }],
      setAside: [],
    };
    const base = {
      title: 'Un agent relit tout',
      summary: 'Deux lectures avant de partir.',
      professions: ['data'],
      tools: ['Cursor'],
    };
    expect(toCreate(draft({ imported, text: 'x' }))).toEqual({
      ...base,
      source: 'github',
      github_url: 'https://github.com/nom/depot/tree/main/skills',
    });
    expect(toCreate(draft({ source: 'files', imported, steps: ' Une \n\nDeux' }))).toEqual({
      ...base,
      source: 'files',
      files: [{ path: 'AGENTS.md', content: 'Rules' }],
      steps: ['Une', 'Deux'],
    });
  });
});

describe('a refusal of the server', () => {
  const refusal = (...fields: string[]) =>
    new ApiError({
      status: 422,
      code: 'VALIDATION_ERROR',
      violations: fields.map((field) => ({ field, code: 'invalid_value' as const })),
    });
  const sent = [{ path: 'AGENTS.md' }, { path: 'rules/api.md' }];

  it('is written on its field', () => {
    expect(serverErrors(refusal('/github_url', 'lesson', '/steps/2'), []).errors).toEqual({
      url: 'setups.err.url',
      lesson: 'setups.err.refused',
      steps: 'setups.err.refused',
    });
  });

  it.each(['/files/1/content', 'files/rules/api.md', 'rules/api.md'])(
    'names the file behind %s',
    (field) => {
      expect(serverErrors(refusal(field), sent)).toEqual({
        errors: { files: 'setups.err.files.refusedAll' },
        refusedPaths: ['rules/api.md'],
      });
    },
  );

  it('is left to the general notice when it names no field of the page', () => {
    expect(serverErrors(refusal('/other'), sent)).toEqual({ errors: {}, refusedPaths: [] });
    expect(serverErrors(new Error('x'), sent)).toEqual({ errors: {}, refusedPaths: [] });
  });
});
