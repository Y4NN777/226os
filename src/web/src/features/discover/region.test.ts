import { describe, expect, it } from 'vitest';
import { WEST_AFRICA, categoriesOf, listQuery } from './region';

describe('WEST_AFRICA', () => {
  it('lists the 16 West African ISO codes', () => {
    expect(WEST_AFRICA).toHaveLength(16);
    expect(WEST_AFRICA).toContain('SN');
    expect(WEST_AFRICA).not.toContain('KE');
  });
});

describe('listQuery', () => {
  it('asks for 50 items of every country by default', () => {
    expect(listQuery({})).toEqual({ limit: 50 });
  });
  it('forwards q, type and category', () => {
    expect(listQuery({ q: 'momo', type: 'api', category: 'payments' })).toEqual({
      limit: 50,
      q: 'momo',
      type: 'api',
      category: 'payments',
    });
  });
  it('sends only the picked country', () => {
    expect(listQuery({ country: 'SN' })).toEqual({ limit: 50, country: ['SN'] });
  });
  it('sends its 16 countries for West Africa', () => {
    expect(listQuery({ region: 'west' })).toEqual({ limit: 50, country: [...WEST_AFRICA] });
  });
});

describe('categoriesOf', () => {
  it('asks once without a category, once for a named one, and once for each one of a need', () => {
    expect(categoriesOf({})).toEqual([undefined]);
    expect(categoriesOf({ category: 'ai-models' })).toEqual(['ai-models']);
    expect(categoriesOf({ need: 'messages' })).toEqual(['sms-ussd', 'chat-messaging']);
  });
});
