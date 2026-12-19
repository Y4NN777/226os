import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberSession, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { ownReading, reading } from './testFixtures';

const address = '/apprendre/a-suivre';
const path = '/learn/readings';
const page = (items: unknown[], next: string | null = null) =>
  jsonResponse({ items, next_cursor: next });
const off = {
  'GET /learn/industry-links': () => jsonResponse({ items: [], next_cursor: null, themes: [] }),
};

async function open(
  routes: Parameters<typeof mockApi>[0] = {},
  { signedIn = true, at = address } = {},
) {
  setLanguages(['fr-FR']);
  const fetchMock = mockApi({
    ...off,
    [`GET ${path}`]: () => page([]),
    ...(signedIn ? { 'GET /auth/session': () => jsonResponse(memberSession) } : {}),
    ...routes,
  });
  const view = await renderApp(at);
  await screen.findByRole('heading', { level: 1, name: 'À suivre' });
  return { ...view, fetchMock, user: userEvent.setup({ delay: null }) };
}

beforeEach(() => {
  stubDialog();
});

describe('the pages members recommend', () => {
  it('says who recommends a page and where it leads, and vouches for nothing', async () => {
    await open({ [`GET ${path}`]: () => page([reading(1)]) }, { signedIn: false });
    const section = within(await screen.findByRole('region', { name: 'Lectures partagées' }));
    const row = section.getByRole('listitem');
    const link = within(row).getByRole('link', { name: /^Lecture 1/ });
    expect(link).toHaveAttribute('href', 'https://blog.example/lecture/1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
    expect(row).toHaveTextContent('blog.example');
    expect(row).toHaveTextContent('Une raison assez longue pour convaincre.');
    expect(row).toHaveTextContent('Recommandé par Kofi');
    expect(within(row).getByRole('link', { name: 'Kofi' })).toHaveAttribute(
      'href',
      '/profils/kofi',
    );
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('names nobody when the member has left', async () => {
    const gone = {
      id: '00000000-0000-0000-0000-000000000000',
      username: 'deleted-account',
      display_name: 'deleted-account',
      deleted: true,
    };
    await open({ [`GET ${path}`]: () => page([reading(1, { shared_by: gone })]) });
    const row = await screen.findByText('Membre supprimé');
    expect(row.closest('a')).toBeNull();
    expect(screen.queryByText('deleted-account')).toBeNull();
  });

  it('lets a member take back their own, after asking', async () => {
    const own = ownReading(1);
    let items = [own, reading(2)];
    const { user, fetchMock } = await open({
      [`GET ${path}`]: () => page(items),
      [`DELETE ${path}/${own.id}`]: () => {
        items = [reading(2)];
        return new Response(null, { status: 204 });
      },
    });
    const section = within(await screen.findByRole('region', { name: 'Lectures partagées' }));
    expect(section.getAllByRole('button', { name: /^Retirer/ })).toHaveLength(1);
    await user.click(section.getByRole('button', { name: 'Retirer «\u00A0Lecture 1\u00A0»' }));
    expect(callsTo(fetchMock, `DELETE ${path}/${own.id}`)).toHaveLength(0);
    await user.click(await screen.findByRole('button', { name: 'Retirer' }));
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /^Lecture 1/ })).not.toBeInTheDocument();
    });
    expect(callsTo(fetchMock, `DELETE ${path}/${own.id}`)).toHaveLength(1);
    expect(screen.getByRole('link', { name: /^Lecture 2/ })).toBeInTheDocument();
    expect(screen.getByText('La lecture est retirée.').closest('[role="status"]')).toHaveFocus();
  });

  it('says when the readings cannot be loaded, and tries again', async () => {
    let isDown = true;
    const { user } = await open({
      [`GET ${path}`]: () =>
        isDown ? problemResponse(503, 'SERVICE_UNAVAILABLE') : page([reading(1)]),
    });
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.queryByText('Rien à suivre pour l’instant')).toBeNull();
    isDown = false;
    await user.click(retry);
    expect(await screen.findByRole('link', { name: /^Lecture 1/ })).toBeInTheDocument();
  });

  it('filters both lists by the theme of the address, and offers the themes of both', async () => {
    const { fetchMock } = await open(
      { [`GET ${path}`]: () => page([reading(1)]) },
      { at: `${address}?theme=web` },
    );
    const themes = within(await screen.findByRole('navigation', { name: 'Thèmes' }));
    expect(themes.getByRole('link', { name: 'Web' })).toHaveAttribute('aria-current', 'true');
    const asked = callsTo(fetchMock, `GET ${path}`).map((r) =>
      new URL(r.url).searchParams.get('theme'),
    );
    expect(asked).toContain('web');
  });
});

describe('sharing a page', () => {
  async function fill(
    user: Awaited<ReturnType<typeof open>>['user'],
    url = 'https://blog.example/a',
  ) {
    const form = within(await screen.findByRole('form', { name: 'Partager une lecture' }));
    await user.type(form.getByRole('textbox', { name: 'Adresse' }), url);
    await user.type(form.getByRole('textbox', { name: 'Titre' }), 'Mesurer d’abord');
    await user.type(
      form.getByRole('textbox', { name: 'Pourquoi la lire' }),
      'Une méthode claire, à lire avant de choisir.',
    );
    return form;
  }

  it('asks a visitor to sign in, and brings them back to the form', async () => {
    await open({}, { signedIn: false });
    expect(
      await screen.findByRole('link', { name: 'Se connecter pour partager une lecture' }),
    ).toHaveAttribute('href', '/connexion?next=%2Fapprendre%2Fa-suivre%3Fpartager%3Doui');
  });

  it('tells an unverified member to confirm their address first, without a form to fill in vain', async () => {
    const user = { ...memberSession.user, email_verified: false };
    await open(
      { 'GET /auth/session': () => jsonResponse({ ...memberSession, user }) },
      { at: `${address}?partager=oui` },
    );
    expect(await screen.findByRole('link', { name: 'Confirmer mon adresse' })).toHaveAttribute(
      'href',
      '/verifier-email',
    );
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('sends the member’s own words, once, with the theme and the language', async () => {
    const { user, fetchMock, router } = await open({
      [`POST ${path}`]: () => jsonResponse(reading(3), { status: 201 }),
    });
    await user.click(await screen.findByRole('link', { name: 'Partager une lecture' }));
    const form = await fill(user);
    await selectOption(form.getByRole('combobox', { name: /Thème/ }), 'Sécurité');
    await user.click(form.getByRole('button', { name: 'Partager' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `POST ${path}`)).toHaveLength(1);
    });
    const [request] = callsTo(fetchMock, `POST ${path}`);
    expect(request?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await request?.json()).toEqual({
      url: 'https://blog.example/a',
      title: 'Mesurer d’abord',
      reason: 'Une méthode claire, à lire avant de choisir.',
      theme: 'security',
      lang: 'fr',
    });
    // The form gives way to the list.
    await waitFor(() => {
      expect(screen.queryByRole('form')).not.toBeInTheDocument();
    });
    expect(router.state.location.search).toEqual({});
    expect(
      screen.getByText('Votre lecture est partagée.').closest('[role="status"]'),
    ).toHaveFocus();
  });

  it('opens with the theme of the address already chosen', async () => {
    await open({}, { at: `${address}?theme=mobile&partager=oui` });
    const form = within(await screen.findByRole('form', { name: 'Partager une lecture' }));
    expect(form.getByRole('combobox', { name: /Thème/ })).toHaveTextContent('Mobile');
  });

  it('checks the fields before sending, and takes the focus to the first one to correct', async () => {
    const { user, fetchMock } = await open({}, { at: `${address}?partager=oui` });
    const form = within(await screen.findByRole('form', { name: 'Partager une lecture' }));
    await user.type(form.getByRole('textbox', { name: 'Adresse' }), 'http://blog.example');
    await user.type(form.getByRole('textbox', { name: 'Pourquoi la lire' }), 'Très bien');
    await user.click(form.getByRole('button', { name: 'Partager' }));
    expect(await form.findByText(/adresse commence par https/)).toBeInTheDocument();
    expect(form.getByText('De 3 à 150 caractères.')).toBeInTheDocument();
    expect(form.getByText('De 20 à 280 caractères.')).toBeInTheDocument();
    expect(form.getByText('Choisissez un thème.')).toBeInTheDocument();
    await waitFor(() => {
      expect(form.getByRole('textbox', { name: 'Adresse' })).toHaveFocus();
    });
    expect(callsTo(fetchMock, `POST ${path}`)).toHaveLength(0);
  });

  it.each([
    [
      'a page already there',
      () =>
        problemResponse(409, 'STATE_CONFLICT', {
          violations: [{ field: '/url', code: 'duplicate' }],
        }),
      'Cette page a déjà été partagée.',
    ],
    [
      'an address the server refuses',
      () =>
        problemResponse(422, 'VALIDATION_ERROR', {
          violations: [{ field: '/url', code: 'invalid_format' }],
        }),
      /adresse commence par https/,
    ],
  ])('says it on the field for %s, and keeps what was typed', async (_, answer, message) => {
    const { user } = await open(
      { [`POST ${path}`]: answer },
      { at: `${address}?theme=web&partager=oui` },
    );
    const form = await fill(user);
    await user.click(form.getByRole('button', { name: 'Partager' }));
    expect(await form.findByText(message)).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Titre' })).toHaveValue('Mesurer d’abord');
  });

  it('explains any other refusal above the form', async () => {
    const { user } = await open(
      { [`POST ${path}`]: () => problemResponse(403, 'EMAIL_NOT_VERIFIED') },
      { at: `${address}?theme=web&partager=oui` },
    );
    const form = await fill(user);
    await user.click(form.getByRole('button', { name: 'Partager' }));
    expect(await form.findByText('Confirmez d’abord votre adresse e-mail.')).toBeInTheDocument();
  });
});
