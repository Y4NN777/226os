import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { fillTags } from '../../test/tags';

type PublicProfile = components['schemas']['PublicProfile'];
type MyProfile = components['schemas']['MyProfile'];
type ProfileField = components['schemas']['ProfileField'];

function publicProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    username: 'awa',
    display_name: 'Awa Traoré',
    bio: 'Je construis des outils de paiement.',
    country: 'BF',
    languages: ['fr', 'mos'],
    skills: ['go', 'react'],
    github: 'awa-dev',
    open_to_collab: true,
    profile_visibility: 'public',
    joined_at: '2026-11-01T10:00:00Z',
    ...overrides,
  };
}

function myProfile(missing: ProfileField[]): MyProfile {
  return {
    username: 'awa',
    display_name: 'Awa Traoré',
    intent: missing.includes('intent') ? null : 'learn',
    skills: missing.includes('skills') ? [] : ['go'],
    country: missing.includes('country') ? null : 'BF',
    languages: missing.includes('languages') ? [] : ['fr'],
    github: missing.includes('github') ? null : 'awa-dev',
    portfolio_url: null,
    bio: missing.includes('bio') ? null : 'Bonjour',
    open_to_collab: false,
    field_visibility: {},
    profile_visibility: 'public',
    checklist_missing: missing,
  };
}

function member(routes = {}) {
  return mockApi({ 'GET /auth/session': () => jsonResponse(memberSession), ...routes });
}

async function expectAlert(text: string) {
  expect(await screen.findByText(text, { exact: false })).toBeVisible();
}

describe('ProfilePage view', () => {
  it('shows the public profile in French, with links to GitHub', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' })).toBeVisible();
    const crumbs = screen.getByRole('navigation', { name: 'Fil d’Ariane' });
    expect(within(crumbs).getByRole('link', { name: 'Accueil' })).toHaveAttribute('href', '/');
    expect(within(crumbs).getByRole('link', { name: 'Connect' })).toHaveAttribute(
      'href',
      '/connect',
    );
    expect(within(crumbs).getByText('Awa Traoré')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('@awa')).toBeVisible();
    expect(screen.getByText('Je construis des outils de paiement.')).toBeVisible();
    expect(screen.getByText('Burkina Faso')).toBeVisible();
    expect(screen.getByText('React')).toBeVisible();
    expect(screen.getByText('Ouvert aux collaborations')).toBeVisible();
    expect(screen.getByRole('link', { name: /awa-dev/ })).toHaveAttribute(
      'href',
      'https://github.com/awa-dev',
    );
  });

  it('shows a member known by a pseudonym once, without repeating it as a handle', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles/awa': () => jsonResponse(publicProfile({ display_name: 'awa' })),
    });
    await renderApp('/profils/awa');
    const hero = within(await screen.findByRole('region', { name: 'awa' }));
    expect(hero.getByRole('heading', { level: 1, name: 'awa' })).toBeVisible();
    expect(hero.queryByText('@awa')).toBeNull();
  });

  it('shows the hero meta line: country code and name, languages and join date', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    const hero = await screen.findByRole('region', { name: 'Awa Traoré' });
    // The code is decoration; the country name is what a screen reader hears.
    expect(within(hero).getByText('BF').closest('[aria-hidden="true"]')).not.toBeNull();
    expect(within(hero).getByText('Burkina Faso')).toBeVisible();
    expect(within(hero).getByText('français, moré')).toBeVisible();
    expect(within(hero).getByText('Membre depuis novembre 2026')).toBeVisible();
    // Someone else's profile: no edit link and no privacy note.
    expect(screen.queryByRole('link', { name: 'Modifier le profil' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Votre e-mail n’est jamais public/)).not.toBeInTheDocument();
  });

  it('gives the member an edit link and the privacy note on their own profile', async () => {
    setLanguages(['fr-FR']);
    member({
      'GET /profiles/awa': () => jsonResponse(publicProfile()),
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile([]) }),
    });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('link', { name: 'Modifier le profil' })).toHaveAttribute(
      'href',
      '/parametres',
    );
    expect(screen.getByText('Votre e-mail n’est jamais public.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Régler ma confidentialité' })).toHaveAttribute(
      'href',
      '/parametres#confidentialite',
    );
  });

  it('reads the hero in English', async () => {
    setLanguages(['en-US']);
    member({
      'GET /profiles/awa': () => jsonResponse(publicProfile()),
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile([]) }),
    });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('link', { name: 'Edit profile' })).toBeVisible();
    expect(screen.getByText('Member since November 2026')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Privacy settings' })).toBeVisible();
  });

  it('links the portfolio by its host, outside the site and without following it', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles/awa': () =>
        jsonResponse(publicProfile({ portfolio_url: 'https://www.awa.dev/travaux' })),
    });
    await renderApp('/profils/awa');
    const link = await screen.findByRole('link', { name: /Portfolio.*awa\.dev/ });
    expect(link).toHaveAttribute('href', 'https://www.awa.dev/travaux');
    expect(link).toHaveAttribute('target', '_blank');
    for (const rel of ['noopener', 'noreferrer', 'nofollow', 'ugc']) {
      expect(link.getAttribute('rel')?.split(' ')).toContain(rel);
    }
    // Nothing is fetched from that site: no preview, no favicon.
    expect(document.querySelector('[src*="awa.dev"]')).toBeNull();
  });

  it.each(['javascript:alert(1)', 'http://awa.dev', null])(
    'draws no portfolio for %s, whatever the server returned',
    async (portfolio_url) => {
      setLanguages(['fr-FR']);
      mockApi({
        'GET /profiles/awa': () =>
          jsonResponse({ ...publicProfile(), ...(portfolio_url ? { portfolio_url } : {}) }),
      });
      await renderApp('/profils/awa');
      await screen.findByRole('heading', { level: 1 });
      expect(screen.queryByText(/Portfolio/)).toBeNull();
    },
  );

  it('renders no GitHub link for a malformed github value', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles/awa': () => jsonResponse(publicProfile({ github: '../evil?x=1' })),
    });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /evil/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/evil/)).not.toBeInTheDocument();
  });

  it('omits fields the server hid, without placeholders', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      'GET /profiles/awa': () =>
        jsonResponse({
          username: 'awa',
          display_name: 'Awa Traoré',
          profile_visibility: 'public',
          joined_at: '2026-11-01T10:00:00Z',
        }),
    });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    expect(screen.queryByText('Pays')).not.toBeInTheDocument();
    expect(screen.queryByText('Compétences')).not.toBeInTheDocument();
    expect(screen.getByText('Awa Traoré n’a pas encore complété son profil.')).toBeVisible();
  });

  it('says nothing about an empty profile when something is filled in', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    expect(screen.queryByText(/pas encore complété son profil/)).not.toBeInTheDocument();
  });

  it('shows the member their checklist, not the empty-profile line, on their own bare profile', async () => {
    setLanguages(['fr-FR']);
    member({
      'GET /profiles/awa': () =>
        jsonResponse({
          username: 'awa',
          display_name: 'Awa Traoré',
          profile_visibility: 'public',
          joined_at: '2026-11-01T10:00:00Z',
        }),
      'GET /me': () =>
        jsonResponse({
          account: memberAccount,
          profile: myProfile(['bio', 'github', 'country', 'languages', 'skills', 'intent']),
        }),
    });
    await renderApp('/profils/awa');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    // Who the page is about comes first, the checklist after.
    expect(heading.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/pas encore complété son profil/)).not.toBeInTheDocument();
  });

  it('shows the same not-found state for a hidden profile, an unknown one and a malformed name', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /profiles/hidden': () => problemResponse(404, 'NOT_FOUND'),
      'GET /profiles/unknown': () => problemResponse(404, 'NOT_FOUND'),
    });
    const texts: (string | null)[] = [];
    for (const name of ['hidden', 'unknown', 'A!']) {
      const { unmount } = await renderApp(`/profils/${encodeURIComponent(name)}`);
      const heading = await screen.findByRole('heading', { level: 1, name: 'Profil introuvable' });
      texts.push(heading.parentElement?.textContent ?? null);
      unmount();
    }
    expect(texts[0]).toBe(texts[1]);
    expect(texts[1]).toBe(texts[2]);
    expect(callsTo(fetchMock, 'GET /profiles/A!')).toHaveLength(0);
  });

  it('reads a 422 on the username as the same not-found state', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => problemResponse(422, 'VALIDATION_ERROR') });
    await renderApp('/profils/awa');
    expect(await screen.findByText('Profil introuvable')).toBeVisible();
  });

  it('shows a retryable error on a server failure', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => problemResponse(500, 'INTERNAL_ERROR') });
    await renderApp('/profils/awa');
    await expectAlert('Une erreur est survenue');
  });

  it('reads in English too', async () => {
    setLanguages(['en-US']);
    mockApi({ 'GET /profiles/awa': () => problemResponse(404, 'NOT_FOUND') });
    await renderApp('/profils/awa');
    expect(await screen.findByText('Profile not found')).toBeVisible();
  });

  it('adds Mon profil to the account menu, pointing at the own profile', async () => {
    setLanguages(['fr-FR']);
    member({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    await user.click(await screen.findByRole('button', { name: /Awa Traoré/ }));
    expect(await screen.findByRole('menuitem', { name: 'Mon profil' })).toHaveAttribute(
      'href',
      '/profils/awa',
    );
  });
});

describe('ProfilePage completion checklist', () => {
  const profileRoutes = { 'GET /profiles/awa': () => jsonResponse(publicProfile()) };

  it('is absent for an anonymous visitor and on someone else’s profile, and asks nothing', async () => {
    setLanguages(['fr-FR']);
    const anonymous = mockApi({
      'GET /profiles/awa': () => jsonResponse(publicProfile()),
    });
    const first = await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    expect(screen.queryByText('Complétez votre profil')).not.toBeInTheDocument();
    expect(callsTo(anonymous, 'GET /me')).toHaveLength(0);
    first.unmount();

    const signedIn = member({
      'GET /profiles/kofi': () =>
        jsonResponse(publicProfile({ username: 'kofi', display_name: 'Kofi' })),
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile(['bio']) }),
    });
    await renderApp('/profils/kofi');
    await screen.findByRole('heading', { level: 1, name: 'Kofi' });
    expect(screen.queryByText('Complétez votre profil')).not.toBeInTheDocument();
    expect(callsTo(signedIn, 'GET /me')).toHaveLength(0);
  });

  it('counts done items next to the meter, as the prototype does', async () => {
    setLanguages(['fr-FR']);
    member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile: myProfile(['bio', 'github', 'country']) }),
    });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    expect(within(card).getByText('4/7')).toBeVisible();
  });

  it('shows progress and one item per missing field, each with its value, on the own profile', async () => {
    setLanguages(['fr-FR']);
    member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile: myProfile(['bio', 'github', 'country']) }),
    });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    expect(within(card).getByRole('progressbar', { name: 'Profil complété' })).toHaveAttribute(
      'aria-valuenow',
      '57',
    );
    expect(within(card).getAllByRole('listitem')).toHaveLength(3);
    expect(within(card).getByText(/Qui vous êtes, en quelques lignes/)).toBeVisible();
    expect(within(card).queryByRole('combobox', { name: /Compétences/ })).not.toBeInTheDocument();
  });

  it('offers the Connect directory opt-in in the own-profile checklist', async () => {
    setLanguages(['fr-FR']);
    let saved: unknown;
    member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile: myProfile(['open_to_collab']) }),
      'PATCH /me/profile': async (request: Request) => {
        saved = await request.json();
        return jsonResponse(myProfile([]));
      },
    });
    await renderApp('/profils/awa');
    await userEvent.click(
      await screen.findByRole('checkbox', { name: 'Visible dans l’annuaire Connect' }),
    );
    await userEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
    expect(saved).toEqual({ open_to_collab: true });
  });

  it('saves a field in place, updates the progress and removes the item', async () => {
    setLanguages(['fr-FR']);
    let missing: ProfileField[] = ['bio', 'github'];
    const fetchMock = member({
      ...profileRoutes,
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile(missing) }),
      'PATCH /me/profile': () => {
        missing = ['github'];
        return jsonResponse(myProfile(missing));
      },
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    await user.type(within(card).getByRole('textbox', { name: /Présentation/ }), 'Développeuse.');
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Présentation' }));

    await waitFor(() => {
      expect(within(card).queryByRole('textbox', { name: /Présentation/ })).not.toBeInTheDocument();
    });
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '86');
    const [request] = callsTo(fetchMock, 'PATCH /me/profile');
    expect(request?.headers.get('X-CSRF-Token')).toBeTruthy();
    expect(request?.headers.get('Content-Type')).toContain('application/json');
    expect(await request?.clone().json()).toEqual({ bio: 'Développeuse.' });
  });

  it('normalises country, languages and skills before sending', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({
          account: memberAccount,
          profile: myProfile(['country', 'languages', 'skills']),
        }),
      'PATCH /me/profile': () => jsonResponse(myProfile(['languages', 'skills'])),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    await selectOption(within(card).getByRole('button', { name: /^Pays/ }), 'Burkina Faso');
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Pays' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(1);
    });
    expect(await callsTo(fetchMock, 'PATCH /me/profile')[0]?.clone().json()).toEqual({
      country: 'BF',
    });
  });

  it('saves languages chosen by name as codes, and skills as tags', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile: myProfile(['languages', 'skills']) }),
      'PATCH /me/profile': () => jsonResponse(myProfile(['languages', 'skills'])),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    await fillTags(
      within(card).getByRole('combobox', { name: /Langues parlées/ }),
      'français, moore',
    );
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Langues parlées' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(1);
    });
    await fillTags(
      within(card).getByRole('combobox', { name: /Compétences/ }),
      'Go, Mobile Money, Agents IA',
    );
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Compétences' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(2);
    });
    const bodies = await Promise.all(
      callsTo(fetchMock, 'PATCH /me/profile').map((request) => request.clone().json()),
    );
    expect(bodies).toEqual([
      { languages: ['fr', 'mos'] },
      { skills: ['go', 'mobile-money', 'agents'] },
    ]);
  });

  it('refuses a malformed value locally and shows server violations on the field', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      ...profileRoutes,
      'GET /me': () =>
        jsonResponse({ account: memberAccount, profile: myProfile(['github', 'languages']) }),
      'PATCH /me/profile': () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/github', code: 'invalid_format' }],
        }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });

    await fillTags(within(card).getByRole('combobox', { name: /Langues parlées/ }), 'klingon');
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Langues parlées' }));
    expect(await within(card).findByText(/Choisissez de 1 à 10 langues/)).toBeVisible();
    expect(callsTo(fetchMock, 'PATCH /me/profile')).toHaveLength(0);

    await user.type(within(card).getByRole('textbox', { name: /Identifiant GitHub/ }), 'awa-dev');
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Identifiant GitHub' }));
    expect(await within(card).findByText(/Indiquez votre identifiant GitHub/)).toBeVisible();
    expect(within(card).getByRole('textbox', { name: /Identifiant GitHub/ })).toBeInvalid();
  });

  it('removes the whole card at 100 %', async () => {
    setLanguages(['fr-FR']);
    let missing: ProfileField[] = ['intent'];
    member({
      ...profileRoutes,
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile(missing) }),
      'PATCH /me/profile': () => {
        missing = [];
        return jsonResponse(myProfile(missing));
      },
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    await user.click(within(card).getByRole('radio', { name: 'Apprendre' }));
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Ce qui vous amène' }));
    await waitFor(() => {
      expect(screen.queryByText('Complétez votre profil')).not.toBeInTheDocument();
    });
  });

  it('is not shown when nothing is missing', async () => {
    setLanguages(['fr-FR']);
    member({
      ...profileRoutes,
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile([]) }),
    });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    await waitFor(() => {
      expect(screen.queryByText('Complétez votre profil')).not.toBeInTheDocument();
    });
  });

  it('explains an unverified or refused save on the card', async () => {
    setLanguages(['fr-FR']);
    member({
      ...profileRoutes,
      'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile(['bio']) }),
      'PATCH /me/profile': () => problemResponse(403, 'EMAIL_NOT_VERIFIED'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    await user.type(within(card).getByRole('textbox', { name: /Présentation/ }), 'Bonjour');
    await user.click(within(card).getByRole('button', { name: 'Enregistrer Présentation' }));
    await expectAlert('Confirmez d’abord votre adresse e-mail.');
  });
});

describe('ProfilePage photo from GitHub', () => {
  it('shows the GitHub avatar in the hero when the username is public', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    const hero = screen.getByRole('region', { name: 'Awa Traoré' });
    const img = hero.querySelector('img');
    expect(img).toHaveAttribute('src', 'https://avatars.githubusercontent.com/awa-dev?s=144');
    expect(img).toHaveAttribute('alt', '');
  });

  it('keeps the initials when the server hid the GitHub username', async () => {
    setLanguages(['fr-FR']);
    const hidden: Partial<PublicProfile> = publicProfile();
    delete hidden.github;
    mockApi({ 'GET /profiles/awa': () => jsonResponse(hidden) });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    const hero = screen.getByRole('region', { name: 'Awa Traoré' });
    expect(hero.querySelector('img')).toBeNull();
    expect(hero.querySelector('.astryx-avatar')).not.toBeNull();
  });
});

describe('Profile checklist GitHub photo hint', () => {
  const routes = (): Record<string, () => Response> => ({
    'GET /profiles/awa': () => jsonResponse(publicProfile()),
    'GET /me': () => jsonResponse({ account: memberAccount, profile: myProfile(['github']) }),
  });

  it('tells the member in French that the photo comes from GitHub', async () => {
    setLanguages(['fr-FR']);
    member(routes());
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complétez votre profil' });
    expect(
      within(card).getByText(
        'Votre photo de profil vient de votre compte GitHub (si ce champ est public).',
      ),
    ).toBeVisible();
  });

  it('tells the member in English that the photo comes from GitHub', async () => {
    setLanguages(['en-US']);
    member(routes());
    await renderApp('/profils/awa');
    const card = await screen.findByRole('region', { name: 'Complete your profile' });
    expect(
      within(card).getByText(
        'Your profile photo comes from your GitHub account (if this field is public).',
      ),
    ).toBeVisible();
  });
});
