import { vi } from 'vitest';

/** jsdom has no modal <dialog>: these stand-ins open and close it, so its content can be read and used in a test. */
export function stubDialog() {
  const proto = HTMLDialogElement.prototype;
  if (!('showModal' in proto)) {
    Object.defineProperty(proto, 'showModal', {
      configurable: true,
      writable: true,
      value: () => undefined,
    });
    Object.defineProperty(proto, 'close', {
      configurable: true,
      writable: true,
      value: () => undefined,
    });
  }
  vi.spyOn(proto, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  vi.spyOn(proto, 'close').mockImplementation(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  });
}
