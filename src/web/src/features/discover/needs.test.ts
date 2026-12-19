import { describe, expect, it } from 'vitest';
import { categoryCodes } from './categories';
import { knownNeeds, needCodes, needOf, needs } from './needs';

describe('needs', () => {
  it('puts payment last, never first', () => {
    expect(needs.at(-1)).toBe('payment');
  });

  it('files each of the 18 categories under exactly one need', () => {
    const filed = needs.flatMap((need) => needCodes[need]);
    expect([...filed].sort()).toEqual([...categoryCodes].sort());
    expect(needOf('ai-language')).toBe('ai');
    expect(needOf('mobile-money')).toBe('payment');
    expect(needOf('something-new')).toBeNull();
  });

  it('keeps only the needs that hold an entry, in display order', () => {
    expect(knownNeeds(['mobile-money', 'ai-models', 'ai-tooling', 'something-new'])).toEqual([
      'ai',
      'payment',
    ]);
  });
});
