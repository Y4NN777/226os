import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Returns `formRef` for the form and `focusFirstInvalid` to call on a failed submit; focus moves
 * after the render that sets `aria-invalid`, so the field is already marked.
 */
export function useInvalidFocus() {
  const formRef = useRef<HTMLFormElement>(null);
  const [requests, setRequests] = useState(0);
  useEffect(() => {
    if (requests === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [requests]);
  const focusFirstInvalid = useCallback(() => {
    setRequests((count) => count + 1);
  }, []);
  return { formRef, focusFirstInvalid };
}
