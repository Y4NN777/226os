import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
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
  return mockApi({ 'GET /auth/session': () => jsonResponse(memberSession), ...routes });
}

// « Enregistrer » and the audiences also exist in other sections, so scope to the privacy one.
function privacySection() {
  return within(screen.getByRole('region', { name: 'Confidentialité' }));
}

/** The choice about the whole profile; each field has its own under it. */
function profileChoice() {
  return within(privacySection().getByRole('radiogroup', { name: /Qui peut voir votre profil/ }));
}

describe('Profile visibility setting (parametres)', () => {
  it('invites an anonymous visitor to sign in, coming back here after', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/parametres#confidentialite');
    const link = await screen.findByRole('link', {
      name: 'Connectez-vous pour choisir qui voit votre profil',
    });
    expect(link).toHaveAttribute('href', '/connexion?next=%2Fparametres');
  });

  it('is shown but disabled, with a clear label, while profiles are not live', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /me': () => new Response(null, { status: 501 }) });
    await renderApp('/parametres#confidentialite');
    expect(await screen.findByText('Bientôt disponible.')).toBeInTheDocument();
    const group = screen.getByRole('radiogroup', { name: /Qui peut voir votre profil/ });
    for (const radio of within(group).getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }
    expect(privacySection().queryByRole('button', { name: 'Enregistrer' })).toBeNull();
  });

  it('says that what is published stays signed, by the pseudonym or the chosen name', async () => {
    setLanguages(['en-US']);
    member({ 'GET /me': () => jsonResponse({ account: memberAccount, profile }) });
    await renderApp('/parametres#confidentialite');
    expect(
      await screen.findByText(
        /what you publish stays signed, with your username or the name you chose\. your projects show your name only to people who can see your profile/i,
      ),
    ).toBeInTheDocument();
  });

  it('saves the chosen visibility with the CSRF token and confirms it', async () => {
    setLanguages(['fr-FR']);
    let saved: unknown;
    const fetchMock = member({
      'GET /me': () => jsonResponse({ account: memberAccount, profile }),
      'PATCH /me/profile': async (request: Request) => {
        saved = await request.json();
        return jsonResponse({ ...profile, profile_visibility: 'members' });
      },
    });
    await renderApp('/parametres#confidentialite');
    await screen.findByRole('radiogroup', { name: /Qui peut voir votre profil/ });
    expect(await profileChoice().findByRole('radio', { name: /Public/ })).toBeChecked();
    await userEvent
      .setup({ delay: null })
      .click(profileChoice().getByRole('radio', { name: /Membres/ }));
    await userEvent
      .setup({ delay: null })
      .click(privacySection().getByRole('button', { name: 'Enregistrer' }));
    expect(await findVisibleText('Visibilité enregistrée.')).toBeInTheDocument();
    expect(saved).toEqual({ profile_visibility: 'members' });
    const [patch] = callsTo(fetchMock, 'PATCH /me/profile');
    expect(patch?.headers.get('X-CSRF-Token')).toBe('csrf-member');
  });

  it('opts into the Connect directory with the field violation on the control', async () => {
    setLanguages(['fr-FR']);
    let saved: unknown;
    member({
      'GET /me': () => jsonResponse({ account: memberAccount, profile }),
      'PATCH /me/profile': async (request: Request) => {
        saved = await request.json();
        if (saved && (saved as { open_to_collab?: boolean }).open_to_collab) {
          return problemResponse(422, 'VALIDATION_ERROR', {
            violations: [{ field: '/open_to_collab', code: 'invalid_value' }],
          });
        }
        return jsonResponse(profile);
      },
    });
    await renderApp('/parametres#confidentialite');
    const optIn = await screen.findByRole('checkbox', { name: 'Visible dans l’annuaire' });
    await userEvent.click(optIn);
    expect(saved).toEqual({ open_to_collab: true });
    expect(optIn).toHaveAccessibleDescription(/Impossible d’enregistrer ce choix/);
  });

  it('keeps the choice and explains when saving fails', async () => {
    setLanguages(['fr-FR']);
    member({
      'GET /me': () => jsonResponse({ account: memberAccount, profile }),
      'PATCH /me/profile': () => problemResponse(429, 'RATE_LIMITED', { retryAfter: 20 }),
    });
    await renderApp('/parametres#confidentialite');
    await screen.findByRole('radiogroup', { name: /Qui peut voir votre profil/ });
    await userEvent
      .setup({ delay: null })
      .click(await profileChoice().findByRole('radio', { name: /Privé/ }));
    await userEvent
      .setup({ delay: null })
      .click(privacySection().getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(screen.getByText(/Réessayez dans 20/)).toBeVisible();
    });
    expect(profileChoice().getByRole('radio', { name: /Privé/ })).toBeChecked();
  });
});

describe('Settings route', () => {
  it('redirects the old /settings address to /parametres', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    const { router } = await renderApp('/settings');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/parametres');
    });
  });
});
