import { useQuery, useQueryClient } from '@tanstack/react-query';

const unavailableKey = ['assistant', 'unavailable'] as const;

/** Without a Retry-After, how long (in seconds) a 503 keeps the assistant closed. */
const DEFAULT_COOLDOWN = 60;

/**
 * The time (ms since epoch) until which the assistant is closed after a 503, or 0. It closes only
 * for the server's Retry-After, so one transient outage does not last until a reload.
 */
export function useUnavailable() {
  const queryClient = useQueryClient();
  const flag = useQuery({
    queryKey: unavailableKey,
    queryFn: () => 0,
    staleTime: Infinity,
    gcTime: Infinity,
    enabled: false,
    initialData: 0,
  });
  return {
    until: flag.data,
    mark: (retryAfter: number | undefined) => {
      queryClient.setQueryData(
        unavailableKey,
        Date.now() + (retryAfter ?? DEFAULT_COOLDOWN) * 1000,
      );
    },
  };
}
