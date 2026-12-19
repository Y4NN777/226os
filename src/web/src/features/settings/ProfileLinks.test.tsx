import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectSegment } from '../../test/segmented';

type MyProfile = components['schemas']['MyProfile'];

const profile: MyProfile = {
  username: 'awa',
  display_name: 'awa',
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

const PATCH = 'PATCH /me/profile';

/** Opens the settings of `stored`; the fake server applies each update and remembers it. */
async function open(stored: Partial<MyProfile> = {}, fail?: () => Response) {
  let current = { ...profile, ...stored };
  const sent: unknown[] = [];
  const fetchMock = mockApi({
    'GET /auth/session': () => jsonResponse(memberSession),
    'GET /me': () => jsonResponse({ account: memberAccount, profile: current }),
    [PATCH]: async (request: Request) => {
      const body = (await request.json()) as Partial<MyProfile>;
      sent.push(body);
      if (fail) return fail();
      current = {
        ...current,
        ...body,
        field_visibility: { ...current.field_visibility, ...body.field_visibility },
      };
      return jsonResponse(current);
    },
  });
  await renderApp('/parametres#profil');
  const region = await screen.findByRole('region', { name: /^(Profil public|Public profile)$/ });
  const user = userEvent.setup({ delay: null });
  for (const name of [/: GitHub$/, /: Portfolio$/]) {
    await user.click(await within(region).findByRole('button', { name }));
  }
  return { links: within(region), sent, fetchMock, user };
}

describe('the links of the profile', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('says that a public GitHub profile can reveal a real name, next to its audience', async () => {
    const { links } = await open({ field_visibility: { github: 'public' } });
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    expect(links.getAllByText(/peut révéler votre vrai nom/)[0]).toBeVisible();
    expect(github.getByRole('radiogroup', { name: 'Qui voit ce lien' })).toBeInTheDocument();
    expect(github.getByRole('radio', { name: 'Public' })).toBeChecked();
    expect(github.queryByRole('button', { name: 'Retirer GitHub' })).toBeNull();
  });

  it('saves the GitHub login with its audience', async () => {
    const { links, sent, user } = await open();
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    await user.type(github.getByRole('textbox'), ' awa-dev ');
    await selectSegment(github.getByRole('radio', { name: 'Membres' }));
    await user.click(github.getByRole('button', { name: 'Enregistrer GitHub' }));
    expect(await github.findByText('Lien enregistré.')).toBeInTheDocument();
    expect(sent).toEqual([{ github: 'awa-dev', field_visibility: { github: 'members' } }]);
  });

  it('removes the GitHub login', async () => {
    const { links, sent, user } = await open({ github: 'awa-dev' });
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    expect(github.getByRole('textbox')).toHaveValue('awa-dev');
    await user.click(github.getByRole('button', { name: 'Retirer GitHub' }));
    await waitFor(() => {
      expect(github.getByRole('textbox')).toHaveValue('');
    });
    expect(sent).toEqual([{ github: null }]);
    expect(github.getByText('Lien retiré.')).toBeInTheDocument();
    expect(github.queryByRole('button', { name: 'Retirer GitHub' })).toBeNull();
  });

  it('refuses an address where a login is expected, and sends nothing', async () => {
    const { links, fetchMock, user } = await open();
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    await user.type(github.getByRole('textbox'), 'https://github.com/awa-dev');
    await user.click(github.getByRole('button', { name: 'Enregistrer GitHub' }));
    await waitFor(() => {
      expect(github.getByRole('textbox')).toBeInvalid();
    });
    expect(github.getAllByText(/sans l’adresse/)).not.toHaveLength(0);
    expect(callsTo(fetchMock, PATCH)).toHaveLength(0);
  });

  it('shows the error of the server on the field', async () => {
    const { links, user } = await open({}, () =>
      problemResponse(422, 'VALIDATION_ERROR', {
        violations: [{ field: '/github', code: 'invalid_format' }],
      }),
    );
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    await user.type(github.getByRole('textbox'), 'awa');
    await user.click(github.getByRole('button', { name: 'Enregistrer GitHub' }));
    await waitFor(() => {
      expect(github.getByRole('textbox')).toBeInvalid();
    });
  });

  it('explains a failure that is not about the field', async () => {
    const { links, user } = await open({}, () =>
      problemResponse(429, 'RATE_LIMITED', { retryAfter: 20 }),
    );
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    await user.type(github.getByRole('textbox'), 'awa');
    await user.click(github.getByRole('button', { name: 'Enregistrer GitHub' }));
    expect(await github.findByText(/Réessayez dans 20/)).toBeVisible();
  });

  it('saves the portfolio with its audience, next to GitHub', async () => {
    const { links, sent, user } = await open();
    expect(links.getAllByText(/GitHub public ou un portfolio/)[0]).toBeVisible();
    const portfolio = within(links.getByRole('group', { name: 'Portfolio' }));
    const input = portfolio.getByRole('textbox');
    expect(input).toHaveAttribute('placeholder', 'https://votre-site.dev');
    await user.type(input, ' https://awa.dev/travaux ');
    await selectSegment(portfolio.getByRole('radio', { name: 'Privé' }));
    await user.click(portfolio.getByRole('button', { name: 'Enregistrer Portfolio' }));
    expect(await portfolio.findByText('Lien enregistré.')).toBeInTheDocument();
    expect(sent).toEqual([
      { portfolio_url: 'https://awa.dev/travaux', field_visibility: { portfolio: 'private' } },
    ]);
  });

  it('removes the portfolio', async () => {
    const { links, sent, user } = await open({
      portfolio_url: 'https://awa.dev/',
      field_visibility: { portfolio: 'members' },
    });
    const portfolio = within(links.getByRole('group', { name: 'Portfolio' }));
    expect(portfolio.getByRole('textbox')).toHaveValue('https://awa.dev/');
    expect(portfolio.getByRole('radio', { name: 'Membres' })).toBeChecked();
    await user.click(portfolio.getByRole('button', { name: 'Retirer Portfolio' }));
    await waitFor(() => {
      expect(portfolio.getByRole('textbox')).toHaveValue('');
    });
    expect(sent).toEqual([{ portfolio_url: null }]);
  });

  it.each([
    'http://awa.dev',
    'javascript:alert(1)',
    'data:text/html,x',
    'awa.dev',
    'HTTPS://awa.dev',
    'https://',
    'https://awa dev',
    'https://awa:secret@awa.dev',
    'https://localhost',
    'https://élan.dev',
  ])('refuses %s as a portfolio and sends nothing', async (value) => {
    const { links, fetchMock, user } = await open();
    const portfolio = within(links.getByRole('group', { name: 'Portfolio' }));
    await user.click(portfolio.getByRole('textbox'));
    await user.paste(value);
    await user.click(portfolio.getByRole('button', { name: 'Enregistrer Portfolio' }));
    await waitFor(() => {
      expect(portfolio.getByRole('textbox')).toBeInvalid();
    });
    expect(portfolio.getAllByText(/Une adresse complète qui commence par https/)).not.toHaveLength(
      0,
    );
    expect(callsTo(fetchMock, PATCH)).toHaveLength(0);
  });

  it.each([
    ['invalid_format' as const, /Une adresse complète qui commence par https/],
    ['too_long' as const, /300 caractères maximum/],
  ])('says in words what the server refused (%s)', async (code, words) => {
    const { links, user } = await open({}, () =>
      problemResponse(422, 'VALIDATION_ERROR', { violations: [{ field: '/portfolio_url', code }] }),
    );
    const portfolio = within(links.getByRole('group', { name: 'Portfolio' }));
    await user.type(portfolio.getByRole('textbox'), 'https://awa.dev');
    await user.click(portfolio.getByRole('button', { name: 'Enregistrer Portfolio' }));
    await waitFor(() => {
      expect(portfolio.getAllByText(words)).not.toHaveLength(0);
    });
  });
});
