import { describe, expect, it } from 'vitest';
import { orderByTaste } from './order';
import { industryLink } from './testFixtures';

const links = [
  industryLink(1, { theme: 'web' }),
  industryLink(2, { theme: 'data' }),
  industryLink(3, { theme: 'web' }),
  industryLink(4, { theme: 'data' }),
];
const ids = (list: typeof links) => list.map((link) => link.title.slice(-1)).join('');

describe('orderByTaste', () => {
  it('raises the themes a person opens, and keeps the dates in order inside each one', () => {
    expect(ids(orderByTaste(links, { data: 3 }))).toBe('2413');
    expect(ids(orderByTaste(links, { data: 1, web: 2 }))).toBe('1324');
  });

  it('changes nothing without a taste, removes nothing, and leaves its input alone', () => {
    expect(ids(orderByTaste(links, {}))).toBe('1234');
    expect(ids(links)).toBe('1234');
    expect(orderByTaste(links, { data: 3 })).toHaveLength(links.length);
  });
});
