import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { purposeStorage } from '../consent/consent';
import { storedItems } from './storage';

/** Every source file under `dir` with this extension, tests left out. */
function sources(dir: string, extension: RegExp, isTest: RegExp): { file: string; text: string }[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => extension.test(file) && !isTest.test(file))
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }));
}

const web = sources('src', /\.tsx?$/, /\.test\.tsx?$|^test\/|schema\.d\.ts$/);
const api = sources('../api', /\.go$/, /_test\.go$/);
const listed = storedItems.flatMap((item) => item.names);

/** `226os.view.*` covers `226os.view.build`. */
function isListed(key: string) {
  return listed.some((name) =>
    name.endsWith('*') ? key.startsWith(name.slice(0, -1)) : name === key,
  );
}

/** Deleted on sight, never written: an earlier version kept the display name in the browser. */
const onlyDeleted = ['226os.displayName'];

/** Written by the landing of `feature/landing/woven-welcome`: drop this line once both are joined. */
const awaited = ['226os.djeliWelcomed'];

// The cookies page must tell the truth: a new cookie or key fails here until it is listed.
describe('the list of the cookies page', () => {
  it('names every browser storage key the site uses', () => {
    const keys = new Set(
      web.flatMap(({ text }) =>
        [...text.matchAll(/['"`](226os\.[A-Za-z][\w.]*)/g)].map((match) => match[1] ?? ''),
      ),
    );
    // The scan works: it sees keys known to exist.
    expect([...keys]).toEqual(expect.arrayContaining(['226os.theme', '226os.consent']));
    const optional = Object.values(purposeStorage);
    const unlisted = [...keys].filter(
      (key) => !isListed(key) && !onlyDeleted.includes(key) && !optional.includes(key),
    );
    expect(unlisted).toEqual([]);
  });

  it('lists no key the code does not use', () => {
    const code = web.filter(({ file }) => !file.startsWith('features/legal/'));
    for (const name of listed.filter((key) => key.startsWith('226os.') && !awaited.includes(key))) {
      const used = code.some(({ text }) => text.includes(name.replace(/\*$/, '')));
      expect(used, name).toBe(true);
    }
  });

  it('lets only two files touch the browser storage, and none another mechanism', () => {
    const touching = web
      .filter(({ text }) => /\b(localStorage|sessionStorage)[.[)]/.test(text))
      .map(({ file }) => file);
    expect(touching.sort()).toEqual(['app/storage.ts', 'features/consent/consent.ts']);
    const others = web.filter(({ text }) => /document\.cookie|indexedDB|caches\.open/.test(text));
    expect(others.map(({ file }) => file)).toEqual([]);
    // The router would otherwise keep scroll positions in sessionStorage.
    expect(web.filter(({ text }) => /scrollRestoration\s*:/.test(text))).toEqual([]);
  });

  it('writes to storage only under a key this test can read', () => {
    for (const { file, text } of web) {
      if (file === 'app/storage.ts' || !/\bwriteStorage\(/.test(text)) continue;
      expect(text, file).toMatch(/['"`]226os\./);
    }
  });

  it('names every cookie the server sets', () => {
    const setting = api.filter(({ text }) => text.includes('http.SetCookie('));
    expect(setting.map(({ file }) => file)).toEqual(['internal/identity/transport/handler.go']);
    const cookies = new Set(
      setting.flatMap(({ text }) =>
        [...text.matchAll(/return "(?:__Host-)?(226os_\w+)"/g)].map(
          (match) => `__Host-${match[1] ?? ''}`,
        ),
      ),
    );
    expect([...cookies].sort()).toEqual(listed.filter((name) => name.startsWith('__Host-')).sort());
    const otherWriters = api.filter(({ text }) => /Set\("Set-Cookie"|Add\("Set-Cookie"/.test(text));
    expect(otherWriters).toEqual([]);
  });
});
