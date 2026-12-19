import { describe, expect, it, vi } from 'vitest';
import { readStorage, removeLegacyKeys, writeStorage } from './storage';

describe('storage', () => {
  it('round-trips a value', () => {
    writeStorage('k', 'v');
    expect(readStorage('k')).toBe('v');
    expect(readStorage('missing')).toBeNull();
  });

  it('never throws when storage is unavailable (private mode, quota)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(readStorage('k')).toBeNull();
    expect(() => {
      writeStorage('k', 'v');
    }).not.toThrow();
  });
});

describe('removeLegacyKeys', () => {
  it('deletes the display name an earlier version kept on this device', () => {
    localStorage.setItem('tiseo.displayName', 'Awa');
    removeLegacyKeys();
    expect(localStorage.getItem('tiseo.displayName')).toBeNull();
  });

  it('does nothing when the key is absent, and never throws when storage is unavailable', () => {
    expect(() => {
      removeLegacyKeys();
    }).not.toThrow();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => {
      removeLegacyKeys();
    }).not.toThrow();
  });
});
