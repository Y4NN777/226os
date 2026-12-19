/**
 * Reads localStorage without ever throwing (private mode, disabled storage); null when
 * unavailable or absent.
 */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Best-effort localStorage write; failures such as quota or private mode are swallowed. */
export function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Persistence is best effort; the in-memory state stays authoritative.
  }
}

/**
 * Keys an earlier version wrote: the display name, which now lives on the account only and must not
 * outlive a sign-out on a shared device, and the folded state of a menu that no longer folds.
 */
const LEGACY_KEYS = ['226os.displayName', '226os.sideNavCollapsed'];

/** Deletes what earlier versions left in this browser. */
export function removeLegacyKeys(): void {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    // Nothing to clean when storage is unavailable.
  }
}
