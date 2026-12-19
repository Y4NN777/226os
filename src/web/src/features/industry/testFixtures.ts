import type { components } from '../../api/schema';

/** A link as the contract describes it. Synthetic data only. */
export function industryLink(
  n: number,
  overrides: Partial<components['schemas']['IndustryLink']> = {},
): components['schemas']['IndustryLink'] {
  return {
    id: `f0000000-0000-4000-8000-00000000000${String(n)}`,
    url: `https://blog.example/${String(n)}`,
    title: `Titre ${String(n)}`,
    source: 'Un blog',
    license: { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
    lang: 'fr',
    theme: 'data',
    published_at: '2026-12-18T09:00:00Z',
    ...overrides,
  };
}
