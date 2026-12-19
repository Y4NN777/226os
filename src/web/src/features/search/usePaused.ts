import { useEffect, useState } from 'react';

/** A text once the person stops typing for `pause` milliseconds, so one request goes out and not one per letter. */
export function usePaused(value: string, pause: number): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPaused(value);
    }, pause);
    return () => {
      clearTimeout(timer);
    };
  }, [value, pause]);
  return paused;
}
