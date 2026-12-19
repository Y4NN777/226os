import { useEffect, type RefObject } from 'react';
import { freeSpot } from './freeSpot';

/** What a person acts on. A link counts by its own words, not by the row it may cover. */
const CONTROLS =
  'button, input, select, textarea, summary, a[href], [role="switch"], [role="radio"], [role="tab"]';
/** The height of the top bar, which the button never enters. */
const CEILING = 72;

/**
 * Moves a fixed button up while a control of the page would be under it: after a scroll, a resize
 * or a change of the page. Only its `translate` changes, so the page is not laid out again.
 */
export function useFreeSpot(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const button = ref.current;
    if (!button) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const { offsetWidth: width, offsetHeight: height } = button;
      const style = getComputedStyle(button);
      const right = window.innerWidth - (parseFloat(style.right) || 0);
      const bottom = window.innerHeight - (parseFloat(style.bottom) || 0);
      const boxes = [...document.querySelectorAll(CONTROLS)]
        .filter((control) => !button.contains(control) && !control.closest('[inert]'))
        .map((control) => control.getBoundingClientRect())
        .filter((box) => box.width > 0 && box.right > right - width - 20 && box.top < bottom + 20);
      const shift = freeSpot(
        { left: right - width, right, bottom, top: bottom - height },
        boxes,
        CEILING,
      );
      button.style.translate = shift > 0 ? `0 ${String(-shift)}px` : '';
    };
    const ask = () => {
      frame ||= requestAnimationFrame(place);
    };
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    const changes = new MutationObserver(ask);
    changes.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      changes.disconnect();
    };
  }, [ref]);
}
