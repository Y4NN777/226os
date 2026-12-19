import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mailbox, supportMail } from './support';

/** Every file a person's screen or mail can come from, tests left out. */
function shown(dir: string, extension: RegExp) {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => extension.test(file) && !/\.test\.tsx?$|_test\.go$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(dir, file), 'utf8') }));
}

// The domain receives no mail (no MX record on 2026-12-19). An address nobody reads is worse than
// none, so `support.ts` alone knows it, and gives it only once it is declared as working.
describe('the team’s mailbox', () => {
  it('is written in one file only', () => {
    const files = [
      ...shown('src', /\.(tsx?|css)$/),
      ...shown('../api', /\.go$/),
      { file: 'index.html', text: readFileSync('index.html', 'utf8') },
    ];
    const found = files.filter(({ text }) => /support@|mailto:/.test(text));
    expect(found.map(({ file }) => file)).toEqual(['components/support.ts']);
  });

  it('is given to a page only while it works', () => {
    const link = supportMail('Retrait');
    if (mailbox.works) expect(link).toBe(`mailto:${mailbox.address}?subject=Retrait`);
    else expect(link).toBeNull();
  });
});
