import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectSegment } from '../../test/segmented';

type MyProfile = components['schemas']['MyProfile'];

const closed = {
  bio: 'private',
  country: 'private',
  languages: 'private',
  skills: 'private',
  github: 'private',
  portfolio: 'private',
} as const;

/** A member as the server creates them today, or with the audiences of an older account. */
const profile = (field_visibility: MyProfile['field_visibility'] = closed): MyProfile => ({
  username: 'awa',
  display_name: 'awa',
  intent: null,
  skills: ['go'],
  country: 'BF',
  languages: ['fr'],
  github: null,
  portfolio_url: null,
  bio: null,
  open_to_collab: false,
  field_visibility,
  profile_visibility: 'public',
  checklist_missing: [],
});

async function open(path: string, me: MyProfile, language = 'fr-FR', patch?: () => Response) {
  setLanguages([language]);
  let current = me;
  const sent: unknown[] = [];
  mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /me': () =>
      jsonResponse({ account: memberAccount, profile: current, account_deletion_open: true }),
    'GET /profiles/awa': () =>
      jsonResponse({ username: 'awa', display_name: 'awa', joined_at: '2026-12-19T10:00:00Z' }),
    'PATCH /me/profile': async (request: Request) => {
      const body = (await request.json()) as Partial<MyProfile>;
      sent.push(body);
      if (patch) return patch();
      current = {
        ...current,
        field_visibility: { ...current.field_visibility, ...body.field_visibility },
      };
      return jsonResponse(current);
    },
  });
  await renderApp(path);
  await screen.findByRole('heading', { level: 1 });
  return sent;
}

describe('who sees each field', () => {
  it('shows the stored audience and saves a new one at once', async () => {
    const sent = await open(
      '/parametres#confidentialite',
      profile({ ...closed, skills: 'public' }),
    );
    const country = within(await screen.findByRole('radiogroup', { name: 'Pays' }));
    expect(country.getByRole('radio', { name: 'Privé' })).toBeChecked();
    const skills = within(screen.getByRole('radiogroup', { name: 'Compétences' }));
    expect(skills.getByRole('radio', { name: 'Public' })).toBeChecked();
    expect(screen.getByRole('radiogroup', { name: 'Langues' })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Présentation' })).toBeInTheDocument();
    await selectSegment(country.getByRole('radio', { name: 'Membres' }));
    await waitFor(() => {
      expect(country.getByRole('radio', { name: 'Membres' })).toBeChecked();
    });
    expect(sent).toEqual([{ field_visibility: { country: 'members' } }]);
  });

  it('goes back to the stored audience when saving fails, and says so', async () => {
    await open('/parametres#confidentialite', profile(), 'fr-FR', () =>
      problemResponse(429, 'RATE_LIMITED', { retryAfter: 20 }),
    );
    const country = within(await screen.findByRole('radiogroup', { name: 'Pays' }));
    await selectSegment(country.getByRole('radio', { name: 'Public' }));
    expect(await screen.findByText(/Réessayez dans 20/)).toBeVisible();
    expect(country.getByRole('radio', { name: 'Privé' })).toBeChecked();
  });
});

describe.each(['/bienvenue', '/profils/awa'])('what only the member sees, on %s', (path) => {
  it('names the fields of a new account', async () => {
    await open(path, profile());
    expect(
      await screen.findByText(
        /Vous êtes la seule personne à voir\s: pays, langues, compétences, présentation, GitHub et portfolio/,
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Choisir qui les voit' })).toHaveAttribute(
      'href',
      '/parametres#confidentialite',
    );
  });

  it('names only what is closed on an older account, and nothing when all is open', async () => {
    await open(path, profile({ ...closed, country: 'public', bio: 'members' }), 'en-US');
    expect(
      await screen.findByText(/Only you can see: languages, skills, GitHub and portfolio/i),
    ).toBeVisible();
  });
});

it('says nothing to a member who opened every field', async () => {
  const all = Object.fromEntries(Object.keys(closed).map((key) => [key, 'public']));
  await open('/profils/awa', profile(all));
  await screen.findByText('Votre e-mail n’est jamais public.');
  expect(screen.queryByText(/seule personne à voir/)).toBeNull();
});
