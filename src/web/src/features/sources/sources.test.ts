import { describe, expect, it } from 'vitest';
import { byProfession, pick, professions, sources } from './sources';

describe('the list of sources', () => {
  it('holds each https home page once', () => {
    const addresses = sources.map(({ url }) => new URL(url));
    for (const address of addresses) {
      expect(address.protocol, address.href).toBe('https:');
      expect(address.href, 'a home page, not a feed').not.toMatch(/feed|rss|atom|\.xml/);
    }
    const plain = addresses.map(({ host, pathname }) => host.replace(/^www\./, '') + pathname);
    expect(new Set(plain).size).toBe(sources.length);
    expect(new Set(sources.map(({ name }) => name)).size).toBe(sources.length);
  });

  it('stays a short list, with at least four sources for every profession', () => {
    expect(sources.length).toBeGreaterThanOrEqual(50);
    expect(sources.length).toBeLessThanOrEqual(70);
    for (const profession of professions) {
      expect(pick({ profession }).length, profession).toBeGreaterThanOrEqual(4);
    }
  });

  it('describes each one in one sentence, in both languages', () => {
    for (const { name, about } of sources) {
      for (const text of [about.fr, about.en]) {
        expect(text, name).toMatch(/^\p{Lu}.{15,130}\.$/u);
        expect(text, name).not.toMatch(/['!]|\.\.\.|[.?] \p{Lu}/u);
      }
      expect(about.fr, name).not.toBe(about.en);
      expect(about.fr, name).not.toMatch(/[^\u00A0][:;?]/);
    }
  });

  it('puts the French and African sources first in each profession', () => {
    for (const profession of professions) {
      const first = pick({ profession }).map(
        (one) => one.lang === 'fr' || one.professions.includes('africa'),
      );
      expect(first.lastIndexOf(true), profession).toBe(first.filter(Boolean).length - 1);
    }
  });

  it('opens with every source of the chosen profession, and repeats none', () => {
    const groups = byProfession(undefined, 'blockchain');
    expect(groups[0]?.profession).toBe('blockchain');
    expect(groups[0]?.items).toEqual(pick({ profession: 'blockchain' }));
    const all = groups.flatMap(({ items }) => items);
    expect(all).toHaveLength(sources.length);
    expect(new Set(all).size).toBe(sources.length);
  });
});
