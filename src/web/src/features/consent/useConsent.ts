import { useSyncExternalStore } from 'react';
import { getConsent, subscribeConsent, type Consent } from './consent';

/** The valid cookie choice, or `null` when there is none; the component follows every change. */
export function useConsent(): Consent | null {
  return useSyncExternalStore(subscribeConsent, getConsent, () => null);
}

/** Whether the person has answered, yes or no: what Djéli's welcome waits for on a phone. */
export function useConsentDecided(): boolean {
  return useConsent() !== null;
}

let isOpen = false;
const listeners = new Set<() => void>();

function setOpen(next: boolean) {
  isOpen = next;
  for (const listener of listeners) listener();
}

/** Opens « Choisir les cookies » from any page: a footer, the cookies page, the card. */
export function openConsentDialog(): void {
  setOpen(true);
}

/** Closes the choice without changing it. */
export function closeConsentDialog(): void {
  setOpen(false);
}

/** Whether the dialog is open; read by `ConsentLayer`, which draws it once for the whole site. */
export function useConsentDialog(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => isOpen,
    () => false,
  );
}
