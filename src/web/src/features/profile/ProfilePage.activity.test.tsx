import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { components } from '../../api/schema';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { page as projectPage, project } from '../build/testFixtures';
import { page as questionPage, question } from '../solve/testFixtures';

type PublicProfile = components['schemas']['PublicProfile'];

const profile: PublicProfile = {
  username: 'awa',
  display_name: 'Awa Traoré',
  bio: 'Je construis des outils de paiement.',
  country: 'BF',
  languages: ['fr'],
  skills: ['go'],
  github: null,
  open_to_collab: true,
  profile_visibility: 'public',
  joined_at: '2026-11-01T10:00:00Z',
};

const asked = question({ title: 'Webhook non reçu' });
const answered = question({
  id: 'b0000000-0000-4000-8000-000000000002',
  title: 'Erreur CORS depuis Go',
});
const built = project({ name: 'kora-sdk' });

function routes(overrides = {}) {
  return {
    'GET /profiles/awa': () => jsonResponse(profile),
    'GET /questions': (request: Request) => {
      const params = new URL(request.url).searchParams;
      if (params.get('author') === 'awa') return questionPage([asked], null, 7);
      if (params.get('answers_by') === 'awa') return questionPage([answered], null, 3);
      return questionPage([]);
    },
    'GET /projects': () => projectPage([built], null, 2),
    ...overrides,
  };
}

describe('ProfilePage activity', () => {
  it('shows the projects, then the answers, then the questions, one under the other', async () => {
    setLanguages(['fr-FR']);
    mockApi(routes());
    await renderApp('/profils/awa');
    const projects = await screen.findByRole('region', { name: 'Projets' });
    const answers = await screen.findByRole('region', { name: 'Réponses' });
    const questions = await screen.findByRole('region', { name: 'Questions' });
    expect(within(projects).getByRole('link', { name: 'kora-sdk' })).toHaveAttribute(
      'href',
      `/build/${built.id}`,
    );
    expect(within(answers).getByRole('link', { name: 'Erreur CORS depuis Go' })).toBeVisible();
    expect(within(questions).getByRole('link', { name: 'Webhook non reçu' })).toBeVisible();
    expect(
      projects.compareDocumentPosition(answers) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      answers.compareDocumentPosition(questions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('asks for the questions the member wrote, answered and owns, by username', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(routes());
    await renderApp('/profils/awa');
    await screen.findByRole('link', { name: 'Webhook non reçu' });
    const questionCalls = callsTo(fetchMock, 'GET /questions').map(
      (call) => new URL(call.url).searchParams,
    );
    expect(questionCalls.some((params) => params.get('author') === 'awa')).toBe(true);
    expect(questionCalls.some((params) => params.get('answers_by') === 'awa')).toBe(true);
    const projectCalls = callsTo(fetchMock, 'GET /projects');
    expect(new URL(projectCalls[0]?.url ?? 'http://x').searchParams.get('owner')).toBe('awa');
  });

  it('loads the next page of a list with its cursor', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(
      routes({
        'GET /questions': (request: Request) => {
          const params = new URL(request.url).searchParams;
          if (params.get('author') !== 'awa') return questionPage([]);
          return params.get('cursor') === 'c2'
            ? questionPage([answered], null, 2)
            : questionPage([asked], 'c2', 2);
        },
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    await screen.findByRole('link', { name: 'Webhook non reçu' });
    await user.click(screen.getByRole('button', { name: 'Afficher plus' }));
    expect(await screen.findByRole('link', { name: 'Erreur CORS depuis Go' })).toBeVisible();
    expect(
      callsTo(fetchMock, 'GET /questions').some(
        (call) => new URL(call.url).searchParams.get('cursor') === 'c2',
      ),
    ).toBe(true);
  });

  it('draws no empty box, and no error, for a member without activity or a hidden one', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(
      routes({
        'GET /questions': () => questionPage([]),
        'GET /projects': () => projectPage([]),
      }),
    );
    await renderApp('/profils/awa');
    await screen.findByRole('region', { name: 'Repères' });
    await waitFor(() => {
      expect(callsTo(fetchMock, 'GET /questions')).toHaveLength(2);
    });
    for (const name of ['Projets', 'Réponses', 'Questions']) {
      expect(screen.queryByRole('region', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument();
  });

  it('offers a retry when one list fails, and keeps the others', async () => {
    setLanguages(['fr-FR']);
    let failures = 0;
    mockApi(
      routes({
        'GET /projects': () =>
          ++failures === 1 ? problemResponse(500, 'INTERNAL_ERROR') : projectPage([built], null, 1),
      }),
    );
    const user = userEvent.setup({ delay: null });
    await renderApp('/profils/awa');
    expect(await screen.findByRole('link', { name: 'Webhook non reçu' })).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: 'kora-sdk' })).toBeVisible();
  });

  it('names the sections in English', async () => {
    setLanguages(['en-US']);
    mockApi(routes());
    await renderApp('/profils/awa');
    expect(await screen.findByRole('region', { name: 'Answers' })).toBeVisible();
    expect(await screen.findByRole('region', { name: 'Projects' })).toBeVisible();
  });

  it('asks for no activity when the profile is not found', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /profiles/awa': () => problemResponse(404, 'NOT_FOUND'),
    });
    await renderApp('/profils/awa');
    expect(await screen.findByText('Profil introuvable')).toBeVisible();
    expect(callsTo(fetchMock, 'GET /questions')).toHaveLength(0);
    expect(callsTo(fetchMock, 'GET /projects')).toHaveLength(0);
  });
});
