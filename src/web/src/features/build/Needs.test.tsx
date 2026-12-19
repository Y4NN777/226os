import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { fillTags } from '../../test/tags';
import { member, need, needId, owner, page, project, projectId } from './testFixtures';

const base = `/projects/${projectId}`;
const routes = {
  [`GET ${base}`]: () => jsonResponse(project()),
  [`GET ${base}/contribution-needs`]: () => page([need()]),
  [`GET ${base}/applications`]: () => page([]),
};

/** The row of one need, found by its title. */
async function row(title = 'Tests d’intégration') {
  const heading = await screen.findByRole('heading', { level: 3, name: title });
  return within(heading.closest('li') as HTMLElement);
}

/** Picks an option in the list its own field controls: two selectors on one form each keep a listbox in the page. */
async function pick(field: RegExp, option: string) {
  const user = userEvent.setup({ delay: null });
  const trigger = screen.getByRole('combobox', { name: field });
  trigger.focus();
  await user.keyboard('{Enter}');
  const list = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
  await user.click(within(list as HTMLElement).getByRole('option', { name: option }));
}

describe('a contribution need', () => {
  it('shows its level, its time and its skills by name', async () => {
    setLanguages(['fr-FR']);
    mockApi(routes);
    await renderApp(`/build/${projectId}?tab=needs`);
    const item = await row();
    expect(item.getByText('2 à 5 h par semaine')).toBeVisible();
    expect(item.getByText('Intermédiaire')).toBeVisible();
    expect(item.getByText('Go')).toBeVisible();
  });

  it('says nothing about level and time when the need never did', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      ...routes,
      [`GET ${base}/contribution-needs`]: () =>
        page([need({ level: null, time_commitment: null })]),
    });
    await renderApp(`/build/${projectId}?tab=needs`);
    const item = await row();
    expect(item.queryByText(/par semaine/)).not.toBeInTheDocument();
    expect(item.queryByText(/Débutant|Intermédiaire|Confirmé/)).not.toBeInTheDocument();
  });

  it('lets the owner say that somebody was found, then open the need again', async () => {
    setLanguages(['fr-FR']);
    let status: 'open' | 'filled' = 'open';
    const fetchMock = owner({
      ...routes,
      [`GET ${base}/contribution-needs`]: () => page([need({ status })]),
      [`PATCH /contribution-needs/${needId}`]: async (request: Request) => {
        status = ((await request.clone().json()) as { status: 'open' | 'filled' }).status;
        return jsonResponse(need({ status }));
      },
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/build/${projectId}?tab=needs`);
    await user.click(await screen.findByRole('button', { name: 'C’est trouvé' }));
    expect(await screen.findByText('Besoin pourvu. Vous pouvez le rouvrir.')).toBeVisible();
    expect(await screen.findByText('Pourvu')).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Rouvrir' }));
    expect(await screen.findByText('Besoin rouvert.')).toBeVisible();
    const sent = callsTo(fetchMock, `PATCH /contribution-needs/${needId}`);
    expect(await Promise.all(sent.map((request) => request.clone().json()))).toEqual([
      { status: 'filled' },
      { status: 'open' },
    ]);
    expect(sent[0]?.headers.get('X-CSRF-Token')).toBeTruthy();
  });

  it('keeps the need as it was and says so when the change is refused', async () => {
    setLanguages(['fr-FR']);
    owner({
      ...routes,
      [`PATCH /contribution-needs/${needId}`]: () => problemResponse(403, 'FORBIDDEN'),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/build/${projectId}?tab=needs`);
    await user.click(await screen.findByRole('button', { name: 'C’est trouvé' }));
    expect(await screen.findByText('Action non autorisée.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'C’est trouvé' })).toBeVisible();
  });

  it('never offers to close or reopen to anybody else', async () => {
    setLanguages(['fr-FR']);
    member({
      ...routes,
      [`GET ${base}/contribution-needs`]: () =>
        page([
          need({
            id: 'e1000000-0000-4000-8000-000000000002',
            title: 'Pourvu hier',
            status: 'filled',
          }),
          need(),
        ]),
    });
    await renderApp(`/build/${projectId}?tab=needs`);
    expect(await screen.findByRole('button', { name: 'Proposer mon aide' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'C’est trouvé' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rouvrir' })).not.toBeInTheDocument();
    // What is still open comes first, whatever the order of the server.
    const titles = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(titles.indexOf('Tests d’intégration')).toBeLessThan(titles.indexOf('Pourvu hier'));
  });

  it('asks the level and the time when a need is added', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = owner({
      ...routes,
      [`POST ${base}/contribution-needs`]: () => jsonResponse(need(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp(`/build/${projectId}?tab=needs`);
    await user.click(await screen.findByRole('button', { name: 'Ajouter un besoin' }));
    await user.type(screen.getByRole('textbox', { name: 'Titre' }), 'Comparer deux modèles');
    await user.type(screen.getByRole('textbox', { name: /^Description/ }), 'Sur le même corpus.');
    await pick(/^Temps/, '2 à 5 h par semaine');
    await pick(/^Niveau/, 'Confirmé');
    await fillTags(screen.getByRole('combobox', { name: /Compétences/ }), 'python');
    await user.click(screen.getByRole('button', { name: 'Publier le besoin' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, `POST ${base}/contribution-needs`)).toHaveLength(1);
    });
    expect(
      await callsTo(fetchMock, `POST ${base}/contribution-needs`)[0]?.clone().json(),
    ).toMatchObject({ skills: ['python'], time_commitment: '2to5', level: 'advanced' });
  });
});

describe('publishing a project that looks for somebody', () => {
  const fill = async (technologies = 'go') => {
    const user = userEvent.setup({ delay: null });
    await renderApp('/build');
    await user.click(await screen.findByRole('button', { name: /^P\w+ un projet$/ }));
    await user.click(screen.getByRole('textbox', { name: /Dépôt GitHub/ }));
    await user.paste('https://github.com/kora-dev/kora-sdk');
    if (technologies) {
      await user.click(screen.getByRole('textbox', { name: /Technologies/ }));
      await user.paste(technologies);
    }
    await user.click(screen.getByRole('switch', { name: /Je cherche quelqu’un/ }));
    await user.click(screen.getByRole('textbox', { name: /^Besoin/ }));
    await user.paste('Tester sur mobile');
    return user;
  };
  const publish = { name: 'Publier le projet' };

  it('creates the project, then the need with its level and time', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      ...routes,
      'GET /projects': () => page([]),
      'POST /projects': () => jsonResponse(project(), { status: 201 }),
      [`POST ${base}/contribution-needs`]: () => jsonResponse(need(), { status: 201 }),
    });
    const user = await fill();
    await user.click(screen.getByRole('textbox', { name: /C’est terminé quand/ }));
    await user.paste('trois téléphones passent');
    await user.click(screen.getByRole('button', publish));
    expect(await screen.findByRole('heading', { level: 1, name: 'kora-sdk' })).toBeVisible();
    const [sent] = callsTo(fetchMock, `POST ${base}/contribution-needs`);
    expect(await sent?.clone().json()).toEqual({
      title: 'Tester sur mobile',
      description: 'C’est terminé quand\u00A0: trois téléphones passent',
      lang: 'fr',
      skills: ['go'],
      time_commitment: 'lt2',
      level: 'intermediate',
    });
  });

  it('asks for a technology, since it says who is looked for', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({ 'GET /projects': () => page([]) });
    const user = await fill('');
    await user.click(screen.getByRole('button', publish));
    expect(await screen.findByText(/Ajoutez au moins une technologie/)).toBeVisible();
    expect(callsTo(fetchMock, 'POST /projects')).toHaveLength(0);
  });

  it('never publishes twice when only the need failed', async () => {
    setLanguages(['fr-FR']);
    let calls = 0;
    const fetchMock = member({
      ...routes,
      'GET /projects': () => page([]),
      'POST /projects': () => jsonResponse(project(), { status: 201 }),
      [`POST ${base}/contribution-needs`]: () =>
        ++calls === 1
          ? problemResponse(503, 'SERVICE_UNAVAILABLE')
          : jsonResponse(need(), { status: 201 }),
    });
    const user = await fill();
    await user.click(screen.getByRole('button', publish));
    expect(
      await screen.findByText('Votre projet est publié, le besoin reste à ajouter'),
    ).toBeVisible();
    expect(screen.getByRole('textbox', { name: /^Besoin/ })).toHaveValue('Tester sur mobile');
    await user.click(screen.getByRole('button', publish));
    expect(await screen.findByRole('heading', { level: 1, name: 'kora-sdk' })).toBeVisible();
    expect(callsTo(fetchMock, 'POST /projects')).toHaveLength(1);
    expect(callsTo(fetchMock, `POST ${base}/contribution-needs`)).toHaveLength(2);
  });
});

describe('a deleted member', () => {
  it('is named without a link to a profile', async () => {
    setLanguages(['fr-FR']);
    mockApi({
      ...routes,
      [`GET ${base}`]: () =>
        jsonResponse(
          project({
            owner: {
              id: '00000000-0000-0000-0000-000000000000',
              username: 'deleted-account',
              display_name: 'Membre supprimé',
              deleted: true,
            },
          }),
        ),
    });
    await renderApp(`/build/${projectId}`);
    expect((await screen.findAllByText('Membre supprimé'))[0]).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Membre supprimé' })).not.toBeInTheDocument();
  });
});
