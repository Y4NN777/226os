import { useCallback, type CSSProperties } from 'react';

/**
 * Attributes for an element that rises into place when it enters the screen: `reveal(2)` is the
 * third item of a staggered group. The look is in landing.css (`[data-reveal]`).
 */
export function reveal(index = 0) {
  return {
    'data-reveal': '',
    style: { ['--rd' as string]: index } as CSSProperties,
  };
}

function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Callback ref for the page root: each `[data-reveal]` below it goes from `before` (not reached
 * yet) to `in`, once. It is a progressive enhancement: without IntersectionObserver, or under
 * reduced motion, nothing is ever hidden. Items added later (data arriving) are picked up by a
 * MutationObserver.
 */
export function useReveal() {
  return useCallback((root: HTMLElement | null) => {
    if (!root || typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Above the screen counts too: a jump down the page must not leave a hole behind it.
          if (!entry.isIntersecting && entry.boundingClientRect.top >= 0) continue;
          entry.target.setAttribute('data-reveal', 'in');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0 },
    );
    const scan = () => {
      for (const node of root.querySelectorAll('[data-reveal=""]')) {
        node.setAttribute('data-reveal', 'before');
        observer.observe(node);
      }
    };
    scan();
    const mutations = typeof MutationObserver === 'undefined' ? null : new MutationObserver(scan);
    mutations?.observe(root, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutations?.disconnect();
      for (const node of root.querySelectorAll('[data-reveal]'))
        node.setAttribute('data-reveal', '');
    };
  }, []);
}
