import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

const questionId = '7a1c2a34-0000-4000-8000-0000000000b1';
const found = (title: string) => ({
  query: title,
  groups: {
    resources: {
      items: [{ type: 'resources', id: 'r1', title: 'Sahel Devkit', snippet: '', lang: 'fr' }],
      has_more: false,
    },
    questions: {
      items: [{ type: 'questions', id: questionId, title, snippet: '', lang: 'fr' }],
      has_more: false,
    },
  },
});

const results = { 'GET /search': () => jsonResponse(found('Webhook dans le désordre')) };

async function field() {
  return screen.findByRole('combobox', { name: 'Rechercher ou demander' });
}

/** Makes the page believe it is on a narrow screen. */
function stubPhone() {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

describe('SearchField', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
    // Not implemented by jsdom.
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('takes the text in the top bar itself, and opens nothing on focus alone', async () => {
    const api = mockApi(results);
    await renderApp('/parametres');
    const input = await field();
    const user = userEvent.setup({ delay: null });
    await user.click(input);
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    await user.type(input, 'w');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo(api, 'GET /search')).toHaveLength(0);
  });

  it('lists the assistant, a few results by kind, then the way to all of them', async () => {
    const api = mockApi(results);
    await renderApp('/parametres');
    const input = await field();
    await userEvent.setup({ delay: null }).type(input, 'webhook');
    const panel = await screen.findByRole('listbox', { name: 'Rechercher ou demander' });
    await within(panel).findByRole('option', { name: 'Webhook dans le désordre' });
    expect(
      within(panel)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Demander à Djéli\u00A0: «\u00A0webhook\u00A0»',
      'Webhook dans le désordre',
      'Sahel Devkit',
      'Voir tous les résultats',
    ]);
    expect(within(panel).getByRole('group', { name: 'Questions' })).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-controls', panel.id);
    expect(screen.getByText('2 résultats proposés')).toHaveAttribute('aria-live', 'polite');
    // One request for the word, not one for each letter.
    expect(callsTo(api, 'GET /search')).toHaveLength(1);
  });

  it('moves with the arrows without losing the cursor, and opens the choice with Enter', async () => {
    mockApi(results);
    const { router } = await renderApp('/parametres');
    const input = await field();
    const user = userEvent.setup({ delay: null });
    await user.type(input, 'webhook');
    const option = await screen.findByRole('option', { name: 'Webhook dans le désordre' });
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(option).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', option.id);
    expect(input).toHaveFocus();
    // Up from the first one goes back to the text, then to the last one.
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/questions/${questionId}`);
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens the full results with Enter alone, where a single field keeps the text and the cursor', async () => {
    mockApi(results);
    const { router } = await renderApp('/parametres');
    await userEvent.setup({ delay: null }).type(await field(), ' webhook {Enter}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/recherche');
    });
    expect(router.state.location.search).toEqual({ q: 'webhook' });
    const page = await screen.findByRole('searchbox', { name: 'Votre recherche' });
    expect(page).toHaveValue('webhook');
    await waitFor(() => {
      expect(page).toHaveFocus();
    });
    expect(screen.queryByRole('combobox', { name: 'Rechercher ou demander' })).toBeNull();
  });

  it('closes on Escape and keeps the text, then empties it', async () => {
    mockApi(results);
    await renderApp('/parametres');
    const input = await field();
    const user = userEvent.setup({ delay: null });
    await user.type(input, 'webhook');
    await screen.findByRole('listbox');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('webhook');
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('closes when one clicks elsewhere', async () => {
    mockApi(results);
    await renderApp('/parametres');
    const user = userEvent.setup({ delay: null });
    await user.type(await field(), 'webhook');
    await screen.findByRole('listbox');
    await user.click(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('takes the cursor with Ctrl K, and with "/" outside a field only', async () => {
    mockApi();
    await renderApp('/parametres');
    const input = await field();
    const user = userEvent.setup({ delay: null });
    await user.keyboard('{Control>}k{/Control}');
    expect(input).toHaveFocus();
    await user.type(input, 'a/b');
    expect(input).toHaveValue('a/b');
    input.blur();
    await user.keyboard('/');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('a/b');
  });

  it('takes the cursor to the field of the results page with Ctrl K', async () => {
    mockApi();
    await renderApp('/recherche');
    const page = await screen.findByRole('searchbox', { name: 'Votre recherche' });
    await userEvent.setup({ delay: null }).keyboard('{Control>}k{/Control}');
    expect(page).toHaveFocus();
  });

  it('never shows the late answer of an older text', async () => {
    let answerOld: (response: Response) => void = () => undefined;
    mockApi({
      'GET /search': (request) =>
        new URL(request.url).searchParams.get('q') === 'web'
          ? new Promise<Response>((resolve) => {
              answerOld = resolve;
            })
          : jsonResponse(found('Récent')),
    });
    await renderApp('/parametres');
    const input = await field();
    const user = userEvent.setup({ delay: null });
    const api = vi.mocked(fetch);
    await user.type(input, 'web');
    await waitFor(() => {
      expect(
        api.mock.calls.some(([call]) => call instanceof Request && call.url.includes('q=web')),
      ).toBe(true);
    });
    await user.type(input, 'hook');
    await screen.findByRole('option', { name: 'Récent' });
    answerOld(jsonResponse(found('Ancien')));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('option', { name: 'Ancien' })).not.toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Récent' })).toBeInTheDocument();
  });

  it('keeps the assistant and the full results when the search fails', async () => {
    const api = mockApi({ 'GET /search': () => problemResponse(500, 'INTERNAL_ERROR') });
    await renderApp('/parametres');
    await userEvent.setup({ delay: null }).type(await field(), 'webhook');
    await waitFor(() => {
      expect(callsTo(api, 'GET /search')).toHaveLength(1);
    });
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it('opens the assistant with the question', async () => {
    mockApi(results);
    await renderApp('/parametres');
    const user = userEvent.setup({ delay: null });
    await user.type(await field(), 'webhook');
    await user.click(await screen.findByRole('option', { name: /^Demander à Djéli/ }));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(await screen.findByRole('complementary', { name: /Djéli/ })).toBeInTheDocument();
  });

  it('is a link to the search page on a phone, with the cursor in its field', async () => {
    stubPhone();
    mockApi();
    const { router } = await renderApp('/parametres');
    const link = await screen.findByRole('link', { name: 'Rechercher ou demander' });
    expect(screen.queryByRole('combobox', { name: 'Rechercher ou demander' })).toBeNull();
    await userEvent.setup({ delay: null }).click(link);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/recherche');
    });
    await waitFor(() => {
      expect(screen.getByRole('searchbox', { name: 'Votre recherche' })).toHaveFocus();
    });
  });
});
