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

describe('SettingsPage display-name form (live profile)', () => {
  it('loads the display name from the API', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres');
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
    await renderApp('/parametres');
    await userEvent.setup({ delay: null }).clear(await screen.findByLabelText(/Nom affiché/));
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Profil' })).getByRole('button', {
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
    await renderApp('/parametres');
    const input = await screen.findByLabelText(/Display name/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'A');
    await userEvent.setup({ delay: null }).tab();
    // Astryx keeps an aria-live region with role "alert" between tests, so check the field itself.
    expect(input).toBeValid();
    expect(screen.queryByText(/at least|Enter a name/)).not.toBeInTheDocument();
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Profile' })).getByRole('button', {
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
    await renderApp('/parametres');
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, '  Awa K.  ');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Profil' })).getByRole('button', {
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
    await renderApp('/parametres');
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'Awa K.');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Profil' })).getByRole('button', {
        name: 'Enregistrer',
      }),
    );
    await findVisibleText('Nom enregistré.');
    expect(await screen.findByRole('button', { name: 'Awa K.' })).toBeInTheDocument();
    expect(localStorage.getItem('226os.displayName')).toBeNull();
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
    await renderApp('/parametres');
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
      within(screen.getByRole('region', { name: 'Profil' })).getByRole('button', {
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
    await renderApp('/parametres');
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
    await renderApp('/parametres');
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'Awa');
    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole('region', { name: 'Profil' })).getByRole('button', {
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

  it('keeps unsaved edits when the language changes, and only relabels the UI', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres');
    const input = await screen.findByLabelText(/Nom affiché/);
    await userEvent.setup({ delay: null }).clear(input);
    await userEvent.setup({ delay: null }).type(input, 'Moussa');
    await selectSegment(screen.getByRole('radio', { name: 'English' }));
    expect(await screen.findByLabelText(/Display name/)).toHaveValue('Moussa');
    expect(localStorage.getItem('226os.locale')).toBe('en');
  });

  it('lets the user choose a theme preference', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres');
    expect(await screen.findByRole('radio', { name: 'Système' })).toBeChecked();
    await selectSegment(screen.getByRole('radio', { name: 'Sombre' }));
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'Sombre' })).toBeChecked();
    });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('226os.theme')).toBe('dark');
  });
});

describe('SettingsPage layout', () => {
  it('groups the settings in named sections, each reachable from the section nav', async () => {
    setLanguages(['fr-FR']);
    member();
    await renderApp('/parametres');
    const nav = await screen.findByRole('navigation', { name: 'Sections des paramètres' });
    const crumbs = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(within(crumbs).getByRole('link', { name: 'Accueil' })).toHaveAttribute('href', '/');
    expect(within(crumbs).getByText('Paramètres')).toHaveAttribute('aria-current', 'page');
    const anchors = [
      ['Profil', 'profil'],
      ['Préférences', 'preferences'],
      ['Confidentialité', 'confidentialite'],
    ] as const;
    for (const [name, id] of anchors) {
      expect(within(nav).getByRole('link', { name })).toHaveAttribute('href', `#${id}`);
      expect(screen.getByRole('region', { name })).toHaveAttribute('id', id);
    }
    expect(
      within(screen.getByRole('region', { name: 'Préférences' })).getByText('Thème'),
    ).toBeVisible();
    expect(
      await within(screen.getByRole('region', { name: 'Profil' })).findByLabelText(/Nom affiché/),
    ).toBeVisible();
    expect(
      await within(screen.getByRole('region', { name: 'Confidentialité' })).findByRole(
        'radiogroup',
        { name: /Qui peut voir votre profil/ },
      ),
    ).toBeVisible();
  });

  it('names the sections in English too', async () => {
    setLanguages(['en-US']);
    member();
    await renderApp('/parametres');
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    expect(within(nav).getByRole('link', { name: 'Profile' })).toBeVisible();
    expect(within(nav).getByRole('link', { name: 'Preferences' })).toBeVisible();
    expect(within(nav).getByRole('link', { name: 'Privacy' })).toBeVisible();
  });
});

describe('SettingsPage preferences', () => {
  it('shows a visible label above the theme and language switches', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/parametres');
    expect(await screen.findByText('Thème')).toBeVisible();
    expect(screen.getByText('Langue')).toBeVisible();
  });
});
