import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|^test\/|testFixtures|schema\.d/.test(file),
  )
  .map((file) => ({ file, text: readFileSync(join('src', file), 'utf8') }));

// A pseudonym is not repeated and a deleted account is words without a link: that holds only if
// every page asks the same helper (components/usePerson.ts).
describe('the way a person is written', () => {
  it('reads the display name in one helper, and where a member edits their own', () => {
    const allowed = [
      'components/personName.ts',
      'features/identity/SignUpPage.tsx',
      'features/settings/DisplayName.tsx',
      'features/settings/DisplayNameForm.tsx',
      'features/settings/useDisplayName.ts',
    ];
    const readers = sources.filter(({ text }) => text.includes('display_name'));
    expect(readers.map(({ file }) => file).filter((file) => !allowed.includes(file))).toEqual([]);
  });

  it('knows a deleted account by the flag of the API, never by its username', () => {
    const second = sources.filter(({ text }) => text.includes('deleted-account'));
    expect(second.map(({ file }) => file)).toEqual([]);
  });
});

describe('the face of Djéli', () => {
  it('is the same everywhere: no generic sparkle stands for her', () => {
    const generic = sources.filter(({ text }) => /sparkle/i.test(text));
    expect(generic.map(({ file }) => file)).toEqual([]);
  });
});
