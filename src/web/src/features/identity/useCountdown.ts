import { useEffect, useState } from 'react';

/** Counts down once per second, then stops at 0. `start(seconds)` begins a countdown. */
export function useCountdown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const id = setTimeout(() => {
      setSeconds((current) => current - 1);
    }, 1000);
    return () => {
      clearTimeout(id);
    };
  }, [seconds]);
  return { seconds, start: setSeconds };
}
