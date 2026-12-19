import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  acceptAll,
  CONSENT_KEY,
  CONSENT_VERSION,
  forgetRefusedData,
  getConsent,
  hasChosen,
  isAllowed,
  purposeStorage,
  refuseAll,
  saveConsent,
  subscribeConsent,
} from './consent';

const feedKey = `${purposeStorage.feed}topics`;

function stored(): unknown {
  return JSON.parse(localStorage.getItem(CONSENT_KEY) ?? 'null');
}

describe('the cookie choice', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-19T10:00:00Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows nothing optional before a choice', () => {
    expect(getConsent()).toBeNull();
    expect(hasChosen()).toBe(false);
    expect(isAllowed('audience')).toBe(false);
    expect(isAllowed('feed')).toBe(false);
    expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
  });

  it('stores the choice on the device with its date and version', () => {
    saveConsent({ audience: false, feed: true });
    expect(stored()).toEqual({
      version: CONSENT_VERSION,
      decidedAt: '2026-12-19T10:00:00.000Z',
      audience: false,
      feed: true,
    });
    expect(hasChosen()).toBe(true);
    expect(isAllowed('feed')).toBe(true);
    expect(isAllowed('audience')).toBe(false);
  });

  it('refuses or accepts everything in one call', () => {
    acceptAll();
    expect(getConsent()).toMatchObject({ audience: true, feed: true });
    refuseAll();
    expect(getConsent()).toMatchObject({ audience: false, feed: false });
  });

  it('asks again after six months, not one day before', () => {
    acceptAll();
    vi.setSystemTime(new Date('2027-06-18T10:00:00Z'));
    expect(hasChosen()).toBe(true);
    vi.setSystemTime(new Date('2027-06-19T10:00:00Z'));
    expect(hasChosen()).toBe(false);
    expect(isAllowed('feed')).toBe(false);
  });

  it.each([
    ['another version', { version: CONSENT_VERSION + 1, decidedAt: '2026-12-01T00:00:00Z' }],
    ['a date in the future', { version: CONSENT_VERSION, decidedAt: '2027-12-01T00:00:00Z' }],
    ['an unreadable date', { version: CONSENT_VERSION, decidedAt: 'hier' }],
  ])('asks again for %s', (_, value) => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ audience: true, feed: true, ...value }));
    expect(getConsent()).toBeNull();
  });

  it.each(['{', 'null', '"oui"', '{"version":1}'])('asks again when %s is stored', (raw) => {
    localStorage.setItem(CONSENT_KEY, raw);
    expect(getConsent()).toBeNull();
  });

  it('counts only an explicit yes as a yes', () => {
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({
        version: CONSENT_VERSION,
        decidedAt: '2026-12-01T00:00:00Z',
        audience: 'x',
        feed: 1,
      }),
    );
    expect(isAllowed('audience')).toBe(false);
    expect(isAllowed('feed')).toBe(false);
  });

  it('deletes what a purpose had stored when it is withdrawn, and nothing else', () => {
    acceptAll();
    localStorage.setItem(feedKey, '["ia"]');
    localStorage.setItem('226os.theme', 'dark');
    saveConsent({ audience: true, feed: true });
    expect(localStorage.getItem(feedKey)).toBe('["ia"]');
    saveConsent({ audience: true, feed: false });
    expect(localStorage.getItem(feedKey)).toBeNull();
    expect(localStorage.getItem('226os.theme')).toBe('dark');
  });

  it('deletes what was stored under a choice that is no longer valid', () => {
    acceptAll();
    localStorage.setItem(feedKey, '["ia"]');
    forgetRefusedData();
    expect(localStorage.getItem(feedKey)).toBe('["ia"]');
    vi.setSystemTime(new Date('2027-12-19T10:00:00Z'));
    forgetRefusedData();
    expect(localStorage.getItem(feedKey)).toBeNull();
  });

  it('tells subscribers about each change until they leave', () => {
    const listener = vi.fn();
    const leave = subscribeConsent(listener);
    refuseAll();
    expect(listener).toHaveBeenCalledTimes(1);
    // The same choice made in another tab.
    window.dispatchEvent(new StorageEvent('storage', { key: CONSENT_KEY }));
    window.dispatchEvent(new StorageEvent('storage', { key: '226os.theme' }));
    expect(listener).toHaveBeenCalledTimes(2);
    leave();
    acceptAll();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('returns the same object while nothing changes, as React asks of a store', () => {
    acceptAll();
    expect(getConsent()).toBe(getConsent());
  });

  it('keeps the choice for the visit when the browser refuses storage', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    refuseAll();
    expect(hasChosen()).toBe(true);
    vi.restoreAllMocks();
    refuseAll();
  });
});
