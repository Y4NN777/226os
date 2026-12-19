import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { memberSession, mockApi } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';

async function open(language: string, path = '/aide', isMember = false) {
  setLanguages([language]);
  mockApi(isMember ? { 'GET /auth/session': () => jsonResponse(memberSession) } : {});
  await renderApp(path);
  return screen.findByRole('heading', { level: 1 });
}

describe('the help page', () => {
  it.each([
    [
      'fr-FR',
      'Aide',
      [
        ['Mot de passe oublié', '/mot-de-passe-oublie'],
        ['Trouver une solution', '/solve#ask'],
        ['Signaler une erreur dans une fiche', '/discover'],
        ['Choisir qui voit votre profil', '/parametres#confidentialite'],
        ['Télécharger vos données ou supprimer votre compte', '/parametres#donnees'],
      ],
    ],
    [
      'en-US',
      'Help',
      [
        ['Forgotten password', '/mot-de-passe-oublie'],
        ['Find a solution', '/solve#ask'],
        ['Report an error in a resource', '/discover'],
        ['Choose who sees your profile', '/parametres#confidentialite'],
        ['Download your data or delete your account', '/parametres#donnees'],
      ],
    ],
  ] as const)('leads to what works (%s)', async (language, title, links) => {
    expect(await open(language)).toHaveTextContent(title);
    await waitFor(() => {
      expect(document.title).toBe(`${title} · Open Stack`);
    });
    const direct = within(screen.getByRole('region', { name: /^(Accès directs|Direct links)$/ }));
    expect(
      direct.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual(links.map(([name, href]) => [name, href]));
  });

  it.each([
    ['fr-FR', /tout le monde peut lire/, /N’y écrivez rien de personnel/],
    ['en-US', /everyone can read it/, /Write nothing personal there/],
  ])('reaches the team in public, and says so (%s)', async (language, isPublic, advice) => {
    await open(language);
    const team = within(
      screen.getByRole('region', { name: /^(Joindre l’équipe|Reach the team)$/ }),
    );
    expect(team.getByText(isPublic)).toBeVisible();
    expect(team.getByText(advice)).toBeVisible();
    const link = team.getByRole('link', { name: /GitHub/ });
    expect(link).toHaveAttribute('href', 'https://github.com/Y4NN777/226os/issues');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it.each([
    ['fr-FR', 'Signaler un message ou une lecture partagée', /le drapeau à côté du contenu/],
    ['en-US', 'Report a message or a shared reading', /the flag next to it/],
  ])('says how to report what somebody wrote (%s)', async (language, title, how) => {
    await open(language);
    expect(screen.getByText(title)).toBeVisible();
    expect(screen.getByText(how)).toBeVisible();
  });

  it('shows no e-mail address: the domain receives no mail', async () => {
    await open('fr-FR');
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it.each(['/conditions', '/connexion', '/'])('is linked from the footer of %s', async (path) => {
    await open('fr-FR', path);
    expect(
      within(await screen.findByRole('contentinfo')).getByRole('link', { name: 'Aide' }),
    ).toHaveAttribute('href', '/aide');
  });
});
