import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

const questionId = 'b0000000-0000-4000-8000-000000000001';
const results = {
  groups: {
    questions: {
      items: [
        { id: questionId, title: 'Un webhook peut-il arriver dans le désordre ?', snippet: '' },
      ],
      has_more: false,
    },
  },
};

async function open() {
  const trigger = await screen.findByRole('button', { name: 'Rechercher sur le site' });
  const user = userEvent.setup({ delay: null });
  await user.click(trigger);
  const dialog = await screen.findByRole('dialog', { name: 'Rechercher sur le site' });
  return { user, trigger, dialog, input: within(dialog).getByRole('combobox') };
}

beforeEach(() => {
  setLanguages(['fr-FR']);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

describe('QuickSearch', () => {
  it('opens with Ctrl K and lists the pages', async () => {
    mockApi();
    await renderApp('/parametres');
    await screen.findByRole('button', { name: 'Rechercher sur le site' });
    await userEvent.setup({ delay: null }).keyboard('{Control>}k{/Control}');
    const dialog = await screen.findByRole('dialog', { name: 'Rechercher sur le site' });
    expect(await within(dialog).findByRole('option', { name: 'Découvrir' })).toBeInTheDocument();
    // Publishing needs an account.
    expect(within(dialog).queryByRole('option', { name: 'Trouver une solution' })).toBeNull();
  });

  it('opens with "/" outside a field, and types it inside one', async () => {
    mockApi();
    await renderApp('/recherche');
    const field = await screen.findByRole('searchbox', { name: 'Votre recherche' });
    const user = userEvent.setup({ delay: null });
    await user.type(field, 'a/b');
    expect(field).toHaveValue('a/b');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    field.blur();
    await user.keyboard('/');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('finds content and opens the one picked', async () => {
    const fetchMock = mockApi({ 'GET /search': () => jsonResponse(results) });
    const { router } = await renderApp('/parametres');
    const { user, dialog, input } = await open();
    await user.type(input, 'webhook');
    await user.click(await within(dialog).findByRole('option', { name: /dans le désordre/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/questions/${questionId}`);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // One request for the word, not one per letter.
    expect(callsTo(fetchMock, 'GET /search')).toHaveLength(1);
  });

  it('opens the full results with Enter alone', async () => {
    mockApi({ 'GET /search': () => jsonResponse({ groups: {} }) });
    const { router } = await renderApp('/parametres');
    const { user, input } = await open();
    await user.type(input, ' webhook {Enter}');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/recherche');
    });
    expect(router.state.location.search).toEqual({ q: 'webhook' });
  });

  it('keeps the pages and the full search when the search fails', async () => {
    mockApi({ 'GET /search': () => new Response(null, { status: 500 }) });
    await renderApp('/parametres');
    const { user, dialog, input } = await open();
    await user.type(input, 'decouvrir');
    expect(
      await within(dialog).findByRole('option', { name: 'Rechercher «\u00A0decouvrir\u00A0»' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Découvrir' })).toBeInTheDocument();
  });

  it('gives the focus back when it closes', async () => {
    mockApi();
    await renderApp('/parametres');
    const { user, trigger } = await open();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(trigger).toHaveFocus();
  });
});
