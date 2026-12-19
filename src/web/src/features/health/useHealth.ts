import { queryOptions, useQuery } from '@tanstack/react-query';
import { fetchHealth } from '../../api/health';

/** Cache keys of the health probe. */
export const healthKeys = { all: ['health'] as const };

/** Query options of GET /healthz; the abort signal cancels the probe on unmount. */
export const healthQuery = queryOptions({
  queryKey: healthKeys.all,
  // The probe reports the truth: no automatic retry hides an outage.
  retry: false,
  queryFn: ({ signal }) => fetchHealth(globalThis.fetch, signal),
});

/** The latest health probe result. */
export function useHealth() {
  return useQuery(healthQuery);
}
