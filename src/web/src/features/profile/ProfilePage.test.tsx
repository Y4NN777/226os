import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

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
    expect(within(crumbs).getByRole('link', { name: 'Connect' })).toHaveAttribute(
      'href',
      '/connect',
    );
    // The title right below names the page: the trail only leads out of it.
    expect(within(crumbs).getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('@awa')).toBeVisible();
    expect(screen.getByText('Je construis des outils de paiement.')).toBeVisible();
    expect(screen.getByText('Burkina Faso')).toBeVisible();
    expect(screen.getByText('React')).toBeVisible();
    expect(screen.getByText('Disponible pour un projet')).toBeVisible();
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
    expect(await screen.findByRole('heading', { level: 1, name: 'awa' })).toBeVisible();
    expect(screen.queryByText('@awa')).toBeNull();
  });

  it('gives the facts at the side: skills, languages and the month of arrival', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    const facts = within(await screen.findByRole('region', { name: 'Repères' }));
    expect(facts.getByText('React')).toBeVisible();
    expect(facts.getByText('Français, moré')).toBeVisible();
    expect(facts.getByText('Membre depuis')).toBeVisible();
    expect(facts.getByText('novembre 2026')).toBeVisible();
    // Who sees the page is the member's business, not a visitor's.
    expect(screen.queryByText(/Visible par/)).not.toBeInTheDocument();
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
      '/parametres#profil',
    );
    expect(screen.getByText('Visible par : tout le monde')).toBeVisible();
    expect(screen.getByText(/Votre e-mail n’est jamais public\./)).toBeVisible();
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
    expect(screen.getByText('November 2026')).toBeVisible();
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

  it('tells the member where to write their introduction, on their own bare profile', async () => {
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
    expect(await screen.findByRole('link', { name: 'Écrire ma présentation' })).toHaveAttribute(
      'href',
      '/parametres#profil',
    );
    // The page shows the person; every form is in the settings.
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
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

describe('ProfilePage photo from GitHub', () => {
  it('shows the GitHub avatar in the hero when the username is public', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /profiles/awa': () => jsonResponse(publicProfile()) });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    const img = screen.getByRole('main').querySelector('img');
    expect(img).toHaveAttribute('src', 'https://avatars.githubusercontent.com/awa-dev?s=192');
    expect(img).toHaveAttribute('alt', '');
  });

  it('keeps the initials when the server hid the GitHub username', async () => {
    setLanguages(['fr-FR']);
    const hidden: Partial<PublicProfile> = publicProfile();
    delete hidden.github;
    mockApi({ 'GET /profiles/awa': () => jsonResponse(hidden) });
    await renderApp('/profils/awa');
    await screen.findByRole('heading', { level: 1, name: 'Awa Traoré' });
    const hero = screen.getByRole('main');
    expect(hero.querySelector('img')).toBeNull();
    expect(hero.querySelector('.astryx-avatar')).not.toBeNull();
  });
});
