import { describe, expect, it } from 'vitest';
import { looseQuery } from './looseQuery';

describe('looseQuery', () => {
  it.each([
    ['Pourquoi ma signature de webhook change-t-elle ?', 'signature or webhook or change-t-elle'],
    ['Un paiement crédité, un paiement perdu', 'paiement or credite or perdu'],
    ['C++ et C# ?', 'c++'],
    ['How do I retry?', 'retry'],
    ['le la ?', ''],
    ['', ''],
  ])('%j searches %j', (text, query) => {
    expect(looseQuery(text)).toBe(query);
  });

  it('keeps six words at most, within the length the server reads', () => {
    expect(looseQuery('alpha bravo charlie delta echo foxtrot golf').split(' or ')).toHaveLength(6);
    const long = looseQuery(['a', 'b', 'c', 'd'].map((letter) => letter.repeat(40)).join(' '));
    expect(long.length).toBeLessThanOrEqual(100);
    expect(long).not.toMatch(/ or?$/);
  });
});
