import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { member, owner, projectId } from '../build/testFixtures';
import { base, collabRoutes, person, self } from './testFixtures';

const team = `${base}/members`;

async function open() {
  const user = userEvent.setup({ delay: null });
  await renderApp(`/build/${projectId}?tab=team`);
  return user;
}

describe('Team', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
    stubDialog();
  });

  it('shows people and their part, without any action for a visitor', async () => {
    mockApi({
      ...collabRoutes([]),
      [`GET ${team}`]: () => jsonResponse({ items: [person(), self()] }),
    });
    await open();
    expect(await screen.findByRole('link', { name: 'Awa Traoré' })).toHaveAttribute(
      'href',
      '/profils/awa',
    );
    expect(screen.getByText('Tests d’intégration')).toBeVisible();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('button', { name: /Retirer|Quitter/ })).toBeNull();
  });

  it('writes a deleted account in words, without a link or a way to remove it', async () => {
    setLanguages(['en-US']);
    const gone = {
      ...self(),
      member: {
        id: '00000000-0000-0000-0000-000000000000',
        username: 'deleted-account',
        display_name: 'Membre supprimé',
        deleted: true,
      },
    };
    owner({
      ...collabRoutes([]),
      [`GET ${team}`]: () => jsonResponse({ items: [gone, gone] }),
    });
    await open();
    expect(await screen.findAllByText('Deleted member')).toHaveLength(2);
    expect(document.body.textContent).not.toContain('supprimé');
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('lets a member stop appearing, then says who still sees them', async () => {
    let listed = true;
    const fetchMock = member({
      ...collabRoutes([]),
      [`GET ${team}`]: () => jsonResponse({ items: [person(), self(listed)] }),
      [`PATCH ${team}/me`]: () => {
        listed = false;
        return new Response(null, { status: 204 });
      },
    });
    const user = await open();
    await user.click(await screen.findByRole('switch', { name: /Apparaître dans l’équipe/ }));
    expect(await screen.findByText('Visible par l’équipe seulement')).toBeVisible();
    expect(await callsTo(fetchMock, `PATCH ${team}/me`)[0]?.clone().json()).toEqual({
      listed: false,
    });
  });

  it('lets a member leave after a confirmation', async () => {
    const fetchMock = member({
      ...collabRoutes([]),
      [`GET ${team}`]: () => jsonResponse({ items: [person(), self()] }),
      [`DELETE ${team}/awa`]: () => new Response(null, { status: 204 }),
    });
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Quitter l’équipe' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Vous ne lirez plus les canaux réservés à l’équipe.');
    await user.click(within(dialog).getByRole('button', { name: 'Quitter l’équipe' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `DELETE ${team}/awa`)).toHaveLength(1);
    });
  });

  it('lets the owner remove someone, and shows a refusal', async () => {
    owner({
      ...collabRoutes([]),
      [`GET ${team}`]: () => jsonResponse({ items: [person(), self()] }),
      [`DELETE ${team}/awa`]: () => problemResponse(500, 'INTERNAL_ERROR'),
    });
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Retirer Awa Traoré' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Retirer Awa Traoré de l’équipe');
    await user.click(within(dialog).getByRole('button', { name: 'Retirer' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
