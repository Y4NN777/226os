import type { components } from '../../api/schema';

type Follow = components['schemas']['Follow'];

/** A followed project, as the contract describes it. Synthetic data only. */
export const followedProject = (n: number): Follow => ({
  kind: 'project',
  followed_at: '2026-12-23T09:00:00Z',
  project: {
    id: `e0000000-0000-4000-8000-00000000000${String(n)}`,
    name: `Projet ${String(n)}`,
    summary: 'Une bibliothèque pour les paiements.',
  },
});

/** A followed person. */
export const followedPerson: Follow = {
  kind: 'person',
  followed_at: '2026-12-23T09:00:00Z',
  person: {
    id: 'f2000000-0000-4000-8000-000000000001',
    username: 'kofi',
    display_name: 'Kofi Mensah',
  },
};
