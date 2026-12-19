import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { mockApi } from '../../test/api';
import { renderWithProviders, setLanguages } from '../../test/render';
import { AssistantProvider } from '../assistant/AssistantProvider';
import { DjeliWelcome } from './DjeliWelcome';

const SEEN = '226os.djeliWelcomed';
const round = { name: 'Demander à Djéli, l’agent' };
const bubble = { name: 'Djéli vous accueille' };

let timers: MockInstance;
const scrolled = vi.fn();

/** The welcome over a page that has the given sections. */
async function open({
  sections = ['projets', 'personnes', 'reponses'],
  consentDecided,
}: { sections?: string[]; consentDecided?: boolean } = {}) {
  setLanguages(['fr-FR']);
  mockApi();
  const root = createRootRoute({
    component: () => (
      <AssistantProvider>
        {sections.map((id) => (
          <section key={id} id={id} />
        ))}
        <DjeliWelcome {...(consentDecided === undefined ? {} : { consentDecided })} />
      </AssistantProvider>
    ),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const view = renderWithProviders(<RouterProvider router={router} />);
  await screen.findByRole('button', round);
  return view;
}

/** Runs the last timer set to open the bubble, as if its time had come. */
function waitOver() {
  const call = timers.mock.calls.filter(
    ([, delay]) => Number(delay) > 4000 && Number(delay) <= 4500,
  );
  act(() => {
    (call.at(-1)?.[0] as (() => void) | undefined)?.();
  });
  return call.length > 0;
}

function phone() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('max-width: 767px'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  timers = vi.spyOn(window, 'setTimeout');
  scrolled.mockReset();
  Element.prototype.scrollIntoView = function (this: Element, options) {
    scrolled(this.id, options);
  };
});
afterEach(() => {
  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
});

describe('Djéli’s welcome', () => {
  it('waits a moment, then says who it is, without taking the focus', async () => {
    await open();
    expect(screen.queryByRole('region', bubble)).not.toBeInTheDocument();
    expect(waitOver()).toBe(true);
    const welcome = within(screen.getByRole('region', bubble));
    // Filled after it is on the page, so that a screen reader announces it, politely.
    const status = welcome.getByRole('status');
    await waitFor(() => {
      expect(status).toHaveTextContent('Bonjour, moi c’est Djéli.');
    });
    expect(status).toHaveTextContent('Je vous fais visiter');
    expect(document.body).toHaveFocus();
    expect(welcome.getByRole('link', { name: 'Créer un compte' })).toHaveAttribute(
      'href',
      '/inscription',
    );
    // The head of the welcome takes the place of the round button.
    expect(screen.queryByRole('button', round)).not.toBeInTheDocument();
  });

  it('comes once: shown means remembered on this device', async () => {
    const first = await open();
    waitOver();
    expect(localStorage.getItem(SEEN)).toBe('1');
    first.unmount();
    timers.mockClear();
    await open();
    expect(waitOver()).toBe(false);
  });

  it('comes sooner to someone who already reads down the page', async () => {
    const now = vi.spyOn(Date, 'now');
    const start = 1_800_000_000_000;
    now.mockReturnValue(start);
    await open();
    Object.defineProperty(window, 'scrollY', { value: 400, configurable: true });
    now.mockReturnValue(start + 900);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByRole('region', bubble)).not.toBeInTheDocument();
    now.mockReturnValue(start + 1900);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.getByRole('region', bubble)).toBeInTheDocument();
  });

  it('visits the three sections, and ends on what to do next', async () => {
    await open();
    waitOver();
    const user = userEvent.setup({ delay: null });
    const welcome = within(screen.getByRole('region', bubble));
    await user.click(welcome.getByRole('button', { name: 'Oui, montrez-moi' }));
    expect(await welcome.findByText('1 sur 3')).toBeInTheDocument();
    expect(scrolled).toHaveBeenLastCalledWith('projets', { block: 'start', behavior: 'smooth' });
    expect(welcome.getByRole('button', { name: 'Suite' })).toHaveFocus();
    await user.click(welcome.getByRole('button', { name: 'Suite' }));
    expect(scrolled).toHaveBeenLastCalledWith('personnes', expect.anything());
    await user.click(welcome.getByRole('button', { name: 'Suite' }));
    expect(scrolled).toHaveBeenLastCalledWith('reponses', expect.anything());
    expect(welcome.getByText('3 sur 3')).toBeInTheDocument();
    await user.click(welcome.getByRole('button', { name: 'Terminer' }));
    expect(welcome.getByText('Vous êtes chez vous.')).toBeInTheDocument();
    expect(welcome.getByRole('link', { name: 'Créer un compte' })).toHaveFocus();
    expect(welcome.getByRole('link', { name: 'Parcourir les projets' })).toHaveAttribute(
      'href',
      '/build',
    );
  });

  it('skips a section that has nothing to show', async () => {
    await open({ sections: ['projets', 'reponses'] });
    waitOver();
    const user = userEvent.setup({ delay: null });
    const welcome = within(screen.getByRole('region', bubble));
    await user.click(welcome.getByRole('button', { name: 'Oui, montrez-moi' }));
    expect(await welcome.findByText('1 sur 2')).toBeInTheDocument();
    await user.click(welcome.getByRole('button', { name: 'Suite' }));
    expect(scrolled).toHaveBeenLastCalledWith('reponses', expect.anything());
  });

  it('hands a problem to the assistant', async () => {
    await open();
    waitOver();
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'J’ai un problème' }));
    expect(
      await screen.findByRole('complementary', { name: 'Djéli, l’agent' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', bubble)).not.toBeInTheDocument();
  });

  it.each(['button', 'Escape'])('closes with the %s and leaves the round button', async (way) => {
    await open();
    waitOver();
    const user = userEvent.setup({ delay: null });
    const close = screen.getByRole('button', { name: 'Fermer l’accueil de Djéli' });
    if (way === 'button') await user.click(close);
    else {
      close.focus();
      await user.keyboard('{Escape}');
    }
    expect(screen.queryByRole('region', bubble)).not.toBeInTheDocument();
    expect(screen.getByRole('button', round)).toHaveFocus();
    // From then on the round button opens the assistant.
    await user.click(screen.getByRole('button', round));
    expect(
      await screen.findByRole('complementary', { name: 'Djéli, l’agent' }),
    ).toBeInTheDocument();
  });

  it('answers at once to someone who presses the round button first', async () => {
    await open();
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', round));
    expect(screen.getByRole('region', bubble)).toBeInTheDocument();
  });

  it('waits on a phone for the choice about cookies, which needs the same place', async () => {
    phone();
    await open({ consentDecided: false });
    expect(waitOver()).toBe(false);
    Object.defineProperty(window, 'scrollY', { value: 400, configurable: true });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    expect(screen.queryByRole('region', bubble)).not.toBeInTheDocument();
  });

  it('does not wait for it on a wide screen, where both fit', async () => {
    await open({ consentDecided: false });
    expect(waitOver()).toBe(true);
    expect(screen.getByRole('region', bubble)).toBeInTheDocument();
  });

  it('does not scroll smoothly under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    await open();
    waitOver();
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Oui, montrez-moi' }));
    expect(scrolled).toHaveBeenLastCalledWith('projets', { block: 'start', behavior: 'auto' });
  });
});
