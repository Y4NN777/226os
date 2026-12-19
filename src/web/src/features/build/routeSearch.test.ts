import { describe, expect, it } from 'vitest';
import { validateBuildSearch, validateProjectSearch } from './routeSearch';

describe('validateBuildSearch', () => {
  it('keeps the values the API accepts', () => {
    expect(
      validateBuildSearch({
        q: ' sms ',
        open: true,
        stage: 'prototype',
        country: 'BF',
        sort: 'needs',
      }),
    ).toEqual({ q: 'sms', open: true, stage: 'prototype', country: 'BF', sort: 'needs' });
  });

  it('reads the flag as text too, as a hand-typed address gives it', () => {
    expect(validateBuildSearch({ open: 'true' })).toEqual({ open: true });
  });

  it('drops unknown stages, sorts and country codes', () => {
    expect(
      validateBuildSearch({ stage: 'done', country: 'bf', sort: 'name', open: false, q: '  ' }),
    ).toEqual({});
  });

  it('leaves the default sort out of the address', () => {
    expect(validateBuildSearch({ sort: 'updated' })).toEqual({});
  });

  it('keeps the other sorts', () => {
    expect(validateBuildSearch({ sort: 'created' })).toEqual({ sort: 'created' });
  });
});

describe('validateProjectSearch', () => {
  const channel = 'e4000000-0000-4000-8000-000000000001';
  it('keeps a known page and the open channel', () => {
    expect(validateProjectSearch({ tab: 'channels', channel })).toEqual({
      tab: 'channels',
      channel,
    });
    expect(validateProjectSearch({ tab: 'team', channel })).toEqual({ tab: 'team' });
  });
  it('drops everything else', () => {
    expect(validateProjectSearch({ tab: 'admin', channel })).toEqual({});
    expect(validateProjectSearch({ tab: 'channels', channel: '../../me' })).toEqual({
      tab: 'channels',
    });
  });
});
