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
  await renderApp('/parametres');
  const region = await screen.findByRole('region', { name: /^(Liens|Links)$/ });
  await within(region).findAllByRole('textbox');
  return { links: within(region), sent, fetchMock, user: userEvent.setup({ delay: null }) };
}

describe('the links of the profile', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it('says that a public GitHub profile can reveal a real name, next to its audience', async () => {
    const { links } = await open();
    const github = within(links.getByRole('group', { name: 'GitHub' }));
    expect(links.getByText(/peut révéler votre vrai nom/)).toBeVisible();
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
});
