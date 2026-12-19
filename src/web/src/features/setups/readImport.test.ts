import { describe, expect, it } from 'vitest';
import { countPieces } from './classify';
import { readImport, type ImportResult } from './readImport';
import { makeZip, type ZipEntry } from './testZip';
import { ImportError } from './zip';

// Built in two parts, so that no scanner takes the test for a leak.
const KEY = `sk-${'a1b2c3d4'.repeat(3)}`;

const zip = (entries: ZipEntry[], end?: Parameters<typeof makeZip>[1]) =>
  readImport([new File([makeZip(entries, end)], 'setup.zip')]);

/** A folder as `webkitdirectory` gives it: plain files with a relative path. */
const folder = (files: Record<string, string | Uint8Array<ArrayBuffer>>) =>
  readImport(
    Object.entries(files).map(([path, content]) =>
      Object.defineProperty(
        new File([content], path.split('/').at(-1) ?? ''),
        'webkitRelativePath',
        {
          value: path,
        },
      ),
    ),
  );

const paths = (result: ImportResult) => result.kept.map(({ path }) => path);
const reasons = (result: ImportResult) =>
  Object.fromEntries(result.setAside.map(({ path, reason }) => [path, reason]));

/** The code of the refusal of a whole import. */
async function refusal(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof ImportError ? error.code : `no refusal: ${String(error)}`;
}

describe('readImport on a folder', () => {
  it('keeps the useful text files, pieces first, without the common top folder', async () => {
    const result = await folder({
      'mine/README.md': 'Read me',
      'mine/skills/review/SKILL.md': 'Review é',
      'mine/agents/qa.toml': 'name = "qa"',
      'mine/.mcp.json': '{}',
      'mine/AGENTS.md': 'Rules',
      'mine/hooks/stop.sh': 'exit 0',
      'mine/commands/git/ship.md': 'Ship',
    });
    expect(paths(result).at(-1)).toBe('README.md');
    expect(result.kept.find(({ path }) => path === 'skills/review/SKILL.md')?.content).toBe(
      'Review é',
    );
    expect(countPieces(result.kept.map(({ kind }) => kind))).toEqual({
      agents: 1,
      skills: 1,
      rules: 1,
      hooks: 1,
      mcp: 1,
      commands: 1,
    });
    expect(result.setAside).toEqual([]);
  });

  it('keeps the top folder when it says what the files are', async () => {
    const result = await folder({ 'agents/qa.md': 'QA', 'agents/lead.md': 'Lead' });
    expect(paths(result)).toEqual(['agents/qa.md', 'agents/lead.md']);
    expect(result.kept.every(({ kind }) => kind === 'agents')).toBe(true);
  });

  it('sets aside, with the reason and never the value, what must not leave', async () => {
    const result = await folder({
      'mine/ok.md': 'ok',
      'mine/.env.local': 'A=1',
      'mine/keys/server.PEM': 'x',
      'mine/id_ed25519': 'x',
      'mine/credentials.json': '{}',
      'mine/photo.png': 'x',
      'mine/leak.md': `use ${KEY} here`,
      'mine/nul.md': new Uint8Array([65, 0, 66]),
      'mine/latin.md': new Uint8Array([0xe9, 0x74, 0xe9]),
      'mine/big.md': 'a'.repeat(200_001),
      'mine/empty.md': '',
      'mine/lost.md': 'a \uFFFD b',
      'mine/node_modules/x/index.js': 'x',
      'mine/.git/config.txt': 'x',
    });
    expect(paths(result)).toEqual(['ok.md']);
    expect(reasons(result)).toEqual({
      '.env.local': 'private',
      'keys/server.PEM': 'private',
      id_ed25519: 'private',
      'credentials.json': 'private',
      'photo.png': 'notText',
      'leak.md': 'secret',
      'nul.md': 'unreadable',
      'latin.md': 'unreadable',
      'big.md': 'tooBig',
      'empty.md': 'empty',
      'lost.md': 'unreadable',
    });
    expect(JSON.stringify(result.setAside)).not.toContain(KEY);
  });

  it('stops at 300 files, and the pieces pass before the rest', async () => {
    const files = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`mine/notes/${String(i)}.md`, 'note']),
    );
    const result = await folder({ ...files, 'mine/AGENTS.md': 'Rules' });
    expect(result.kept).toHaveLength(300);
    expect(paths(result)[0]).toBe('AGENTS.md');
    expect(reasons(result)).toEqual({ 'notes/299.md': 'tooMany' });
  });

  it('stops at 2 MB in total, counted in bytes', async () => {
    // 100 000 « é » are 200 000 bytes: ten of them fill the 2 MB.
    const files = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [`mine/${String(i)}.md`, 'é'.repeat(100_000)]),
    );
    const result = await folder(files);
    expect(result.kept).toHaveLength(10);
    expect(reasons(result)).toEqual({ '10.md': 'total' });
  });

  it('says so when nothing is left to share', async () => {
    const result = await folder({ 'mine/.env': 'A=1', 'mine/a.png': 'x' });
    expect(result.kept).toEqual([]);
    expect(result.setAside).toHaveLength(2);
  });
});

describe('readImport on a zip', () => {
  it('reads deflated and stored entries, behind a comment at the end', async () => {
    const result = await zip(
      [
        { name: 'mine/', data: '', method: 0 },
        { name: 'mine/skills/a/SKILL.md', data: 'Do this' },
        { name: 'mine/AGENTS.md', data: 'Règles', method: 0 },
      ],
      { comment: 'made by hand' },
    );
    expect(result.kept).toEqual([
      { path: 'skills/a/SKILL.md', kind: 'skills', content: 'Do this' },
      { path: 'AGENTS.md', kind: 'rules', content: 'Règles' },
    ]);
  });

  it('reads the paths of a zip written with backslashes', async () => {
    expect(paths(await zip([{ name: 'mine\\agents\\qa.md', data: 'QA' }]))).toEqual([
      'agents/qa.md',
    ]);
  });

  it.each(['../evil.md', 'a/../../evil.md', '/etc/evil.md', 'C:/evil.md', '..\\evil.md'])(
    'refuses the whole zip for the path %s',
    async (name) => {
      expect(
        await refusal(
          zip([
            { name: 'ok.md', data: 'ok' },
            { name, data: 'x' },
          ]),
        ),
      ).toBe('unsafe');
    },
  );

  it('stops a bomb while it unpacks, whatever size it declares', async () => {
    const result = await zip([
      { name: 'ok.md', data: 'ok' },
      { name: 'bomb.md', data: new Uint8Array(50_000_000).fill(97), declaredSize: 10 },
    ]);
    expect(paths(result)).toEqual(['ok.md']);
    expect(reasons(result)).toEqual({ 'bomb.md': 'tooBig' });
  });

  it('stops a bomb spread over many entries that share the same data', async () => {
    const first: ZipEntry = {
      name: '0.md',
      data: new Uint8Array(5_000_000).fill(97),
      declaredSize: 10,
    };
    const others = Array.from({ length: 400 }, (_, i) => ({
      name: `${String(i + 1)}.md`,
      data: new Uint8Array(5_000_000).fill(97),
      declaredSize: 10,
      offset: 0,
    }));
    // The names have other lengths than the first one: the local header is the one that counts.
    expect(await refusal(zip([first, ...others.slice(0, 200)]))).toBe('tooBig');
  });

  it('refuses a password, zip64 and a compression it does not know', async () => {
    expect(await refusal(zip([{ name: 'a.md', data: 'a', flags: 1 }]))).toBe('locked');
    expect(await refusal(zip([{ name: 'a.md', data: 'a' }], { count: 0xffff }))).toBe('unreadable');
    expect(await refusal(zip([{ name: 'a.md', data: 'a', declaredSize: 0xffffffff }]))).toBe(
      'unreadable',
    );
    expect(reasons(await zip([{ name: 'a.md', data: 'a', method: 12 }]))).toEqual({
      'a.md': 'unreadable',
    });
  });

  it('refuses a table or an entry that points outside the file', async () => {
    const entry = { name: 'a.md', data: 'a' };
    expect(await refusal(zip([entry], { offset: 0x7fffffff }))).toBe('unreadable');
    expect(await refusal(zip([entry], { count: 9 }))).toBe('unreadable');
    expect(reasons(await zip([{ ...entry, offset: 0x7fffffff }]))).toEqual({
      'a.md': 'unreadable',
    });
  });

  it('refuses what is not a zip, and one over 20 MB', async () => {
    expect(await refusal(readImport([new File(['hello'], 'a.zip')]))).toBe('unreadable');
    expect(await refusal(readImport([new File([''], 'a.zip')]))).toBe('unreadable');
    expect(await refusal(readImport([new File([new Uint8Array(20_000_001)], 'a.zip')]))).toBe(
      'tooBig',
    );
  });

  it('sets aside links, names the server refuses and repeated paths', async () => {
    const long = `${'a'.repeat(240)}.md`;
    const result = await zip([
      { name: 'ok.md', data: 'ok' },
      { name: 'ok.md', data: 'again' },
      { name: 'link.md', data: '/etc/passwd', mode: 0o120777 },
      { name: 'bell\u0007.md', data: 'x' },
      { name: 'read\u202Edm.md', data: 'x' },
      { name: long, data: 'x' },
    ]);
    expect(result.kept).toEqual([{ path: 'ok.md', kind: 'other', content: 'ok' }]);
    expect(result.setAside.map(({ reason }) => reason)).toEqual(Array(5).fill('path'));
  });
});
