import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogs, locales } from './messages';

// The product is called Open Stack everywhere a person can read it. Internal names (cookies,
// storage keys, domain, packages) keep « 226os »; they never go through the catalogues.
describe('the product name a person reads', () => {
  it.each(locales)('is never « 226 » in a %s message', (locale) => {
    const leaks = Object.entries(catalogs[locale]).filter(([, text]) => text.includes('226'));
    expect(leaks).toEqual([]);
  });

  it('is Open Stack in both languages and in the page served before the app starts', () => {
    expect(catalogs.fr['app.name']).toBe('Open Stack');
    expect(catalogs.en['app.name']).toBe('Open Stack');
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('<title>Open Stack</title>');
    expect(html).not.toContain('226');
  });
});
