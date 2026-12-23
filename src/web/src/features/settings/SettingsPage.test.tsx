import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectSegment } from '../../test/segmented';
import { findVisibleText } from '../../test/visibleText';

type MyProfile = components['schemas']['MyProfile'];

const profile: MyProfile = {
  username: 'awa',
  display_name: 'Awa Traoré',
  intent: null,
  skills: [],
  country: null,
  languages: [],
  github: null,
  portfolio_url: null,
  bio: null,
  open_to_collab: false,
  field_visibility: {},
  profile_visibility: 'public',
  checklist_missing: [],
};

function member(routes = {}) {
  return mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /me': () => jsonResponse({ account: memberAccount, profile }),
    ...routes,
  });
}

/** Opens the form of « Comment on vous voit », which waits behind its row. */
async function openName() {
  await renderApp('/parametres');
  await userEvent
    .setup({ delay: null })
    .click(
      await screen.findByRole('button', { name: /(Comment on vous voit|How people see you)$/ }),
    );
}

describe('SettingsPage display-name form (live profile)', () => {
  it('loads the display name from the API', async () => {
    setLanguages(['fr-FR']);
    member();
    await openName();
    expect(await screen.findByLabelText(/Nom affiché/)).toHaveValue('Awa Traoré');
  });

  it('invites an anonymous visitor to sign in instead of showing the form', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/parametres');
    expect(
      await screen.findByRole('link', { name: 'Connectez-vous pour modifier votre nom' }),
    ).toHaveAttribute('href', '/connexion?next=%2Fparametres');
    expect(screen.queryByLabelText(/Nom affiché/)).toBeNull();
  });

  it('rejects an empty name on submit and sends nothing', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member();
    await openName();
    await userEvent.setup({ delay: null }).clear(await screen.findByLabelText(/Nom affiché/));
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Compte' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Saisissez un nom, ou choisissez votre pseudo.',
      );
    });
    expect(screen.getByLabelText(/Nom affiché/)).toBeInvalid();
    expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(0);
  });

  // The client follows the contract and the server: a 1-character name is valid.
  it('accepts a one-character name, as the contract does', async () => {
    setLanguages(['en-US']);
    const fetchMock = member();
    await openName();
    const input = await screen.findByLabelText(/Display name/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'A');
    await userEvent.setup({ delay: null }).tab();
    // Astryx keeps an aria-live region with role "alert" between tests, so check the field itself.
    expect(input).toBeValid();
    expect(screen.queryByText(/at least|Enter a name/)).not.toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Account' })).getByRole('button', {
        name: 'Save',
      }),
    );
    await waitFor(() => {
      expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(1);
    });
  });

  it('saves a trimmed name with PATCH /me/profile, the CSRF token and a JSON body', async () => {
    setLanguages(['fr-FR']);
    let sent: unknown;
    const fetchMock = member({
      'PATCH /me/profile': async (request: Request) => {
        sent = await request.json();
        return jsonResponse({ ...profile, display_name: 'Awa K.' });
      },
    });
    await openName();
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, '  Awa K.  ');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Compte' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    expect(await findVisibleText('Nom enregistré.')).toBeInTheDocument();
    expect(sent).toEqual({ display_name: 'Awa K.' });
    const [patch] = callsTo(fetchMock, 'PATCH /me/profile');
    expect(patch?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(patch?.headers.get('Content-Type')).toContain('application/json');
  });

  it('shows the new name in the header and keeps no copy in the browser storage', async () => {
    setLanguages(['fr-FR']);
    member({
      'PATCH /me/profile': () => jsonResponse({ ...profile, display_name: 'Awa K.' }),
    });
    await openName();
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'Awa K.');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Compte' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    await findVisibleText('Nom enregistré.');
    expect(await screen.findByRole('button', { name: 'Awa K.' })).toBeInTheDocument();
    expect(localStorage.getItem('tiseo.displayName')).toBeNull();
  });

  it('offers the pseudonym alone, previews it and makes it the shown name', async () => {
    setLanguages(['fr-FR']);
    let sent: unknown;
    member({
      'PATCH /me/profile': async (request: Request) => {
        sent = await request.json();
        return jsonResponse({ ...profile, display_name: 'awa' });
      },
    });
    await openName();
    const user = userEvent.setup({ delay: null });
    const group = within(await screen.findByRole('radiogroup', { name: 'Comment on vous voit' }));
    expect(group.getByRole('radio', { name: 'Un nom et mon pseudo' })).toBeChecked();
    const preview = screen.getByRole('group', { name: 'Aperçu' });
    expect(preview).toHaveTextContent('Awa Traoré@awa');
    const input = screen.getByLabelText(/Nom affiché/);
    await user.clear(input);
    await user.type(input, 'Awa K.');
    expect(preview).toHaveTextContent('Awa K.@awa');

    await user.click(group.getByRole('radio', { name: 'Mon pseudo' }));
    expect(preview.textContent).toBe('awa');
    expect(screen.queryByLabelText(/Nom affiché/)).toBeNull();
    await user.click(
      within(screen.getByRole('region', { name: 'Compte' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    await waitFor(() => {
      expect(sent).toEqual({ display_name: 'awa' });
    });
    expect(await screen.findByRole('button', { name: 'awa' })).toBeInTheDocument();
  });

  it('starts on the pseudonym for someone known by it, with an empty name to fill', async () => {
    setLanguages(['en-US']);
    member({
      'GET /me': () =>
        jsonResponse({
          account: { ...memberAccount, display_name: 'awa' },
          profile: { ...profile, display_name: 'awa' },
        }),
    });
    await openName();
    const user = userEvent.setup({ delay: null });
    const group = within(await screen.findByRole('radiogroup', { name: 'How people see you' }));
    expect(group.getByRole('radio', { name: 'My username' })).toBeChecked();
    await user.click(group.getByRole('radio', { name: 'A name and my username' }));
    expect(screen.getByLabelText(/Display name/)).toHaveValue('');
  });

  it('shows the server violation on the name field', async () => {
    setLanguages(['fr-FR']);
    member({
      'PATCH /me/profile': () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/display_name', code: 'too_long' }],
        }),
    });
    await openName();
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'Awa');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Compte' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Le nom doit contenir 80 caractères au plus.',
      );
    });
    expect(screen.getByLabelText(/Nom affiché/)).toBeInvalid();
    expect(screen.queryByText('Nom enregistré.')).toBeNull();
  });

  it('changes the language of the page at once, and remembers it', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres#apparence');
    await selectSegment(await screen.findByRole('radio', { name: 'English' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    expect(localStorage.getItem('tiseo.locale')).toBe('en');
  });

  it('lets the user choose a theme preference', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres#apparence');
    expect(await screen.findByRole('radio', { name: 'Système' })).toBeChecked();
    await selectSegment(screen.getByRole('radio', { name: 'Sombre' }));
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked();
    });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('tiseo.theme')).toBe('dark');
  });
});

describe('SettingsPage layout', () => {
  const titles = [
    'Compte',
    'Profil public',
    'Confidentialité',
    'Notifications',
    'Apparence',
    'Données',
  ];

  it('shows one section at a time, the account first, the others from the menu', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres');
    const nav = within(await screen.findByRole('navigation', { name: 'Sections des paramètres' }));
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual(titles);
    expect(nav.getByRole('link', { name: 'Compte' })).toHaveAttribute('aria-current', 'page');
    const account = within(await screen.findByRole('region', { name: 'Compte' }));
    expect(await account.findByText('awa@example.org · Confirmée')).toBeVisible();
    expect(account.getByRole('link', { name: 'Modifier\u00A0: Mot de passe' })).toHaveAttribute(
      'href',
      '/mot-de-passe-oublie',
    );
    await userEvent
      .setup({ delay: null })
      .click(nav.getByRole('link', { name: 'Confidentialité' }));
    expect(await screen.findByRole('region', { name: 'Confidentialité' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Compte' })).toBeNull();
    // No trail above a page of the menu.
    expect(screen.queryByRole('navigation', { name: 'Fil d’Ariane' })).toBeNull();
  });

  it.each([
    ['#confidentialite', 'Confidentialité'],
    ['#donnees', 'Données'],
    ['#liens', 'Profil public'],
    ['#preferences', 'Apparence'],
    ['#inconnu', 'Compte'],
  ])('opens the section of the address %s', async (hash, title) => {
    setLanguages(['fr-FR']);
    member();
    await renderApp(`/parametres${hash}`);
    expect(await screen.findByRole('region', { name: title })).toBeVisible();
  });

  it('gives the focus back to the row when its form closes', async () => {
    setLanguages(['fr-FR']);
    member({ 'PATCH /me/profile': () => jsonResponse({ ...profile, bio: 'Des outils.' }) });
    await renderApp('/parametres#profil');
    const user = userEvent.setup({ delay: null });
    const row = await screen.findByRole('button', { name: 'Ajouter\u00A0: Présentation' });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    await user.type(screen.getByRole('textbox', { name: /Présentation/ }), 'Des outils.');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Des outils.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Modifier\u00A0: Présentation' })).toHaveFocus();
  });

  it('names the sections in English too', async () => {
    setLanguages(['en-US']);
    member();
    await renderApp('/parametres');
    const nav = within(await screen.findByRole('navigation', { name: 'Settings sections' }));
    expect(nav.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Account',
      'Public profile',
      'Privacy',
      'Notifications',
      'Appearance',
      'Data',
    ]);
  });
});
