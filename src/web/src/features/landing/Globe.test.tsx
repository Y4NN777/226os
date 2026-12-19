import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { components } from '../../api/schema';
import { mockApi } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

type Project = components['schemas']['Project'];

const project = (n: number, country: string | null): Project => ({
  id: `9a1c2a34-0000-4000-8000-00000000001${String(n)}`,
  name: `Projet ${String(n)}`,
  github_url: `https://github.com/y4nn777/p${String(n)}`,
  description: 'Un projet',
  lang: 'fr',
  technologies: ['data'],
  visibility: 'public',
  // The owner's own country is never used for the map.
  owner: { id: '1', username: 'awa', display_name: 'Awa Traoré', country: 'SN' },
  open_needs_count: 0,
  stage: 'active',
  license_spdx: null,
  country_code: country,
  related: [],
  created_at: '2026-11-14T10:00:00Z',
  updated_at: '2026-11-14T10:00:00Z',
});

async function open(projects: Project[], tools: object[] = []) {
  setLanguages(['fr-FR']);
  const empty = () => jsonResponse({ items: [], next_cursor: null });
  mockApi({
    'GET /projects': () => jsonResponse({ items: projects, next_cursor: null }),
    'GET /profiles': empty,
    'GET /learn/articles': empty,
    'GET /resources': () => jsonResponse({ items: tools, next_cursor: null }),
  });
  const timers = vi.spyOn(window, 'setInterval');
  const view = await renderApp('/');
  await screen.findByRole('heading', { level: 1 });
  const card = () => view.container.querySelector<HTMLAnchorElement>('a.lp-map-card');
  /** Runs the clock of the card once. */
  const tick = () => {
    const call = timers.mock.calls.filter(([, delay]) => delay === 5200).at(-1);
    act(() => {
      (call?.[0] as (() => void) | undefined)?.();
    });
  };
  return { ...view, card, tick, timers };
}

/** jsdom lays nothing out: give the map and the card a size. */
function layOut() {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(636);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(216);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(66);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the card that travels around the map', () => {
  it('shows one real project at a time, with its country and its owner, and links to it', async () => {
    const { card, tick } = await open([project(1, 'BF'), project(2, null), project(3, 'KE')]);
    await waitFor(() => {
      expect(card()).toHaveTextContent('Projet 1');
    });
    // By pseudonym only: this page is read by everybody.
    expect(card()).toHaveTextContent('Burkina Faso · awa');
    expect(card()).not.toHaveTextContent('Traoré');
    expect(card()).toHaveAttribute('href', `/build/${project(1, null).id}`);
    tick();
    // Project 2 names no country: it is nowhere on the map.
    expect(card()).toHaveTextContent('Projet 3');
    expect(card()).toHaveTextContent('Kenya');
    tick();
    expect(card()).toHaveTextContent('Projet 1');
  });

  it('marks one point per country, the one of the project shown being lit', async () => {
    const { container, card } = await open([project(1, 'BF'), project(2, 'BF'), project(3, 'KE')]);
    await waitFor(() => {
      expect(card()).not.toBeNull();
    });
    expect(container.querySelectorAll('.lp-place')).toHaveLength(2);
    expect(container.querySelectorAll('.lp-place[data-on="true"]')).toHaveLength(1);
  });

  it('adds real tools of other countries while few projects say where they are', async () => {
    const tool = (id: string, name: string, countries: string[], provenance = 'live') => ({
      id,
      name,
      countries,
      provenance,
      category: 'sms-ussd',
      sdk_languages: [],
      summary: '',
      verification_status: 'verified',
      updated_at: '2026-11-14T10:00:00Z',
    });
    const { card, tick } = await open(
      [project(1, 'BF')],
      [
        tool('t1', 'Outil de démo', ['GH'], 'demo'),
        tool('t2', 'Outil burkinabè', ['BF']),
        tool('t3', 'Outil kényan', ['KE']),
      ],
    );
    await waitFor(() => {
      expect(card()).toHaveTextContent('Projet 1');
    });
    tick();
    // Burkina Faso already has its project, and a demo entry never travels.
    expect(card()).toHaveTextContent('Outil kényan');
    expect(card()).toHaveAttribute('href', '/discover/t3');
    tick();
    expect(card()).toHaveTextContent('Projet 1');
  });

  it('is absent when no project names a country; the map stays', async () => {
    const { container, card } = await open([project(1, null)]);
    await screen.findByRole('region', { name: 'Projets à rejoindre' });
    expect(card()).toBeNull();
    expect(container.querySelectorAll('.lp-band').length).toBeGreaterThan(10);
  });

  it('waits while it is hovered, focused, off screen or in a hidden tab', async () => {
    const { container, card, tick } = await open([project(1, 'BF'), project(3, 'KE')]);
    await waitFor(() => {
      expect(card()).toHaveTextContent('Projet 1');
    });
    const link = card() as HTMLAnchorElement;
    fireEvent.pointerEnter(link);
    tick();
    expect(card()).toHaveTextContent('Projet 1');
    fireEvent.pointerLeave(link);
    act(() => {
      link.focus();
    });
    tick();
    expect(card()).toHaveTextContent('Projet 1');
    act(() => {
      link.blur();
    });
    const hero = container.querySelector('.lp-hero');
    hero?.setAttribute('data-live', 'false'); // what useLandingMotion sets in both other cases
    tick();
    expect(card()).toHaveTextContent('Projet 1');
    hero?.setAttribute('data-live', 'true');
    tick();
    expect(card()).toHaveTextContent('Projet 3');
  });

  it('does not travel under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { card, timers } = await open([project(1, 'BF'), project(3, 'KE')]);
    await waitFor(() => {
      expect(card()).toHaveTextContent('Projet 1');
    });
    expect(timers.mock.calls.some(([, delay]) => delay === 5200)).toBe(false);
  });

  it('draws the thread once the map has a size, and nothing at all before', async () => {
    const { container, card } = await open([project(1, 'BF')]);
    await waitFor(() => {
      expect(card()).not.toBeNull();
    });
    expect(container.querySelector('.lp-thread')).toBeNull();
    layOut();
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(container.querySelector('.lp-thread')?.getAttribute('d')).toMatch(
      /^M[\d.]+ [\d.]+Q[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/,
    );
    expect(card()?.style.transform).toMatch(/^translate\(-?\d+px, ?\d+px\)$/);
  });
});
