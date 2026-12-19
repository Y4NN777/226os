import { describe, expect, it } from 'vitest';
import { groupFiles, groupOf } from './tree';
import type { FileKind, SetupFile } from './types';

const file = (path: string, kind: FileKind = 'other'): SetupFile => ({ path, kind, content: 'x' });

/** The tree as short text: « kind: name(attached, attached) ». */
const drawn = (files: SetupFile[]) =>
  groupFiles(files).map(
    ({ kind, entries }) =>
      `${kind}: ${entries
        .map(({ name, folder, attached }) =>
          [
            folder ? `${folder}>${name}` : name,
            attached.length > 0 ? `(${attached.map((each) => each.name).join(', ')})` : '',
          ].join(''),
        )
        .join(' ')}`,
  );

describe('the tree of the files', () => {
  it('groups by kind in one order, without the empty kinds', () => {
    expect(
      drawn([
        file('README.md'),
        file('.mcp.json', 'mcp'),
        file('.claude/commands/go.md', 'commands'),
        file('.claude/hooks/check.py', 'hooks'),
        file('.claude/agents/lead.md', 'agents'),
        file('AGENTS.md', 'rules'),
      ]),
    ).toEqual([
      'rules: AGENTS.md',
      'agents: lead',
      'hooks: check.py',
      'commands: go.md',
      'mcp: .mcp.json',
      'other: README.md',
    ]);
  });

  it('names a skill after its folder and keeps its files with it, the deepest skill first', () => {
    expect(
      drawn([
        file('skills/go/SKILL.md', 'skills'),
        file('skills/go/references/patterns.md'),
        file('skills/go/inner/SKILL.md', 'skills'),
        file('skills/go/inner/a.txt'),
        file('skills/golang.md'),
        file('skills/go/hooks/x.sh', 'hooks'),
      ]),
    ).toEqual(['skills: go(patterns.md) inner(a.txt)', 'hooks: x.sh', 'other: golang.md']);
  });

  it('calls a skill at the root by its file, with everything that has no kind', () => {
    expect(drawn([file('SKILL.md', 'skills'), file('notes/a.md')])).toEqual([
      'skills: SKILL.md(a.md)',
    ]);
  });

  it('tells two files of the same name apart by their folder', () => {
    expect(
      drawn([
        file('CLAUDE.md', 'rules'),
        file('web/CLAUDE.md', 'rules'),
        file('a/review/SKILL.md', 'skills'),
        file('b/review/SKILL.md', 'skills'),
      ]),
    ).toEqual(['rules: CLAUDE.md web>CLAUDE.md', 'skills: a>review b>review']);
  });

  it('finds the group of a file, attached ones included', () => {
    const groups = groupFiles([file('s/go/SKILL.md', 'skills'), file('s/go/a.md'), file('b.md')]);
    expect(groupOf(groups, 's/go/a.md')).toBe('skills');
    expect(groupOf(groups, 'b.md')).toBe('other');
    expect(groupOf(groups, 'c.md')).toBeUndefined();
  });
});
