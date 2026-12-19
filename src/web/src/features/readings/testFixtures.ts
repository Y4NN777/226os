import type { components } from '../../api/schema';
import { memberAccount } from '../../test/api';

/** A page a member recommends, as the contract describes it. Synthetic data only. */
export function reading(
  n: number,
  overrides: Partial<components['schemas']['SharedReading']> = {},
): components['schemas']['SharedReading'] {
  return {
    id: `f1000000-0000-4000-8000-00000000000${String(n)}`,
    url: `https://blog.example/lecture/${String(n)}`,
    host: 'blog.example',
    title: `Lecture ${String(n)}`,
    reason: 'Une raison assez longue pour convaincre.',
    lang: 'fr',
    theme: 'web',
    shared_by: {
      id: 'f2000000-0000-4000-8000-000000000001',
      username: 'kofi',
      display_name: 'Kofi',
    },
    created_at: '2026-12-18T09:00:00Z',
    ...overrides,
  };
}

/** One of the signed-in member's own. */
export const ownReading = (n: number) =>
  reading(n, {
    shared_by: { id: memberAccount.id, username: 'awa', display_name: 'Awa Traoré' },
  });
