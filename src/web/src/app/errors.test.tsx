import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Suspense, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoadBoundary } from '../components/LoadBoundary';
import { callsTo, memberSession, mockApi } from '../test/api';
import { jsonResponse, renderApp, renderWithProviders, setLanguages } from '../test/render';
import { currentPage } from './reload';

const person = {
  username: 'awa',
  display_name: 'Awa',
  joined_at: '2026-11-01T10:00:00Z',
};
const PROFILE = 'GET /profiles/awa';
/** An answer the page cannot draw: the date makes `Intl` throw while rendering. */
const broken = { ...person, joined_at: 'not a date' };

beforeEach(() => {
  vi.spyOn(currentPage, 'reload').mockImplementation(() => undefined);
  // React reports every caught error; the tests only look at the screen.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

function expectNoTechnicalText() {
  expect(document.body.textContent).not.toMatch(
    /Invalid time|RangeError|TypeError|undefined|Something went wrong|dynamically imported|\bat \w+ \(/,
  );
}

describe('a page that crashes', () => {
  it.each([
    ['fr-FR', 'Cette page n’a pas pu s’afficher', 'Réessayer', 'Retour à l’accueil'],
    ['en-US', 'This page could not be shown', 'Try again', 'Back to home'],
  ])('says so calmly inside the frame (%s)', async (language, title, retry, home) => {
    setLanguages([language]);
    mockApi({ [PROFILE]: () => jsonResponse(broken) });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    const alert = within(screen.getByRole('alert'));
    expect(alert.getByRole('button', { name: retry })).toBeVisible();
    expect(alert.getByRole('link', { name: home })).toHaveAttribute('href', '/');
    // The frame still works around it.
    expect(
      screen.getByRole('navigation', {
        name: language === 'fr-FR' ? 'Navigation principale' : 'Main navigation',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
    expectNoTechnicalText();
  });

  it('asks the server again on « Réessayer », not only draws the same broken answer', async () => {
    setLanguages(['fr-FR']);
    let answer: object = broken;
    const fetchMock = mockApi({ [PROFILE]: () => jsonResponse(answer) });
    await renderApp('/profils/awa');
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    answer = person;
    await userEvent.setup({ delay: null }).click(retry);
    expect(await screen.findByRole('heading', { level: 1, name: 'Awa' })).toBeVisible();
    expect(callsTo(fetchMock, PROFILE).length).toBeGreaterThan(1);
    expect(currentPage.reload).not.toHaveBeenCalled();
  });

  it('is left behind by going to another page', async () => {
    setLanguages(['fr-FR']);
    mockApi({ [PROFILE]: () => jsonResponse(broken) });
    const { router } = await renderApp('/profils/awa');
    await screen.findByRole('button', { name: 'Réessayer' });
    await router.navigate({ to: '/conditions' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Conditions' })).toBeVisible();
  });
});

describe('a frame that crashes', () => {
  it('still gives a page with words, a retry and a way home', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      // A member without a name: the account menu of the top bar cannot be drawn.
      'GET /auth/session': () => jsonResponse({ ...memberSession, user: { id: 'x' } }),
    });
    await renderApp('/conditions');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cette page n’a pas pu s’afficher' }),
    ).toBeVisible();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('button', { name: 'Réessayer' })).toBeVisible();
    expect(main.getByRole('link', { name: 'Retour à l’accueil' })).toHaveAttribute('href', '/');
    expectNoTechnicalText();
  });
});

describe('a part of the site that cannot be loaded after a deployment', () => {
  const Missing = lazy(() =>
    Promise.reject<{ default: () => null }>(
      new TypeError('Failed to fetch dynamically imported module: https://x/assets/A-1.js'),
    ),
  );

  it('offers to reload, reloads only on the click, and can be put away', async () => {
    setLanguages(['fr-FR']);
    function Host() {
      const [isOpen, setOpen] = useState(true);
      return (
        <>
          <p>La page</p>
          {isOpen ? (
            <LoadBoundary
              onClose={() => {
                setOpen(false);
              }}
            >
              <Suspense fallback={null}>
                <Missing />
              </Suspense>
            </LoadBoundary>
          ) : null}
        </>
      );
    }
    renderWithProviders(<Host />);
    const notice = within(await screen.findByRole('alert'));
    expect(notice.getByText(/Le site a été mis à jour/)).toBeVisible();
    // The page around it stays.
    expect(screen.getByText('La page')).toBeVisible();
    expectNoTechnicalText();
    expect(currentPage.reload).not.toHaveBeenCalled();
    const user = userEvent.setup({ delay: null });
    await user.click(notice.getByRole('button', { name: 'Recharger la page' }));
    expect(currentPage.reload).toHaveBeenCalledTimes(1);
    await user.click(notice.getByRole('button', { name: 'Fermer' }));
    await waitFor(() => {
      expect(screen.queryByText(/Le site a été mis à jour/)).toBeNull();
    });
  });

  it('does not speak of an update when the part itself crashes', async () => {
    setLanguages(['en-US']);
    function Broken(): never {
      throw new TypeError("Cannot read properties of undefined (reading 'x')");
    }
    renderWithProviders(
      <LoadBoundary onClose={() => undefined}>
        <Broken />
      </LoadBoundary>,
    );
    const notice = within(await screen.findByRole('alert'));
    expect(notice.getByText(/could not be shown/)).toBeVisible();
    expect(notice.queryByText(/updated/)).toBeNull();
    expectNoTechnicalText();
  });
});
