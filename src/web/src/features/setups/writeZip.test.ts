import { describe, expect, it } from 'vitest';
import { readImport } from './readImport';
import type { SetupFile } from './types';
import { writeZip } from './writeZip';

const file = (path: string, content: string): SetupFile => ({ path, kind: 'other', content });

describe('the zip of a setup', () => {
  it('is read back as it was written, accents and empty lines included', async () => {
    const files: SetupFile[] = [
      { path: 'AGENTS.md', kind: 'rules', content: '# Règles\n\n— é 🌍\n' },
      { path: '.claude/agents/qa.md', kind: 'agents', content: 'QA\r\n' },
      { path: '.claude/skills/été/SKILL.md', kind: 'skills', content: 'x'.repeat(150_000) },
    ];
    const { bytes, left } = writeZip(files);
    expect(left).toEqual([]);
    const read = await readImport([new File([bytes], 'setup.zip')]);
    expect(read.setAside).toEqual([]);
    expect(read.kept).toEqual(files);
  });

  it('leaves out a path that would write somewhere else, and a second file of the same name', async () => {
    const refused = [
      '../x.md',
      '/etc/x.md',
      'C:/x.md',
      'a//x.md',
      'a\\..\\x.md',
      './x.md',
      'a\u202Edm.x',
      '',
    ];
    const { bytes, left } = writeZip([
      ...refused.map((path) => file(path, 'bad')),
      file('a.md', 'first'),
      file('a.md', 'second'),
    ]);
    expect(left).toEqual([...refused, 'a.md']);
    const read = await readImport([new File([bytes], 'setup.zip')]);
    expect(read.kept.map(({ path, content }) => [path, content])).toEqual([['a.md', 'first']]);
  });
});
