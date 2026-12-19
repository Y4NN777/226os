import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { fillTags } from '../../test/tags';
import { article, articleId } from '../learn/testFixtures';
import { member, page, question } from './testFixtures';

// E4: « Un cas différent chez vous ? », from the article to the published question.
const articleRoutes = {
  [`GET /learn/articles/${articleId}`]: () => jsonResponse(article()),
  'GET /questions': () => page([]),
};

async function publish(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole('textbox', { name: 'Titre' }), 'Une question précise');
  await user.type(screen.getByRole('textbox', { name: 'Détail' }), 'Contexte.');
  await fillTags(screen.getByRole('combobox', { name: /Étiquettes/ }), 'go');
  await user.click(screen.getByRole('button', { name: 'Publier la question' }));
}

describe('E4 ask about an article', () => {
  it('from an article: opens the form with the article linked, and createQuestion sends the link', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = member({
      ...articleRoutes,
      'POST /questions': () => jsonResponse(question(), { status: 201 }),
    });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp(`/apprendre/articles/${articleId}`);
    await user.click(await screen.findByRole('link', { name: /Un cas différent chez vous/ }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/solve');
    });
    expect(router.state.location.search).toMatchObject({ link: `article:${articleId}` });
    expect(await screen.findByRole('button', { name: 'Retirer le lien Article' })).toBeVisible();
    await publish(user);

    await waitFor(() => {
      expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(1);
    });
    const [request] = callsTo(fetchMock, 'POST /questions');
    expect(request?.headers.get('X-CSRF-Token')).toBe('csrf-member');
    expect(request?.headers.get('Idempotency-Key')).toBeTruthy();
    const body = (await request?.clone().json()) as Record<string, unknown>;
    expect(body.links).toEqual([{ type: 'article', id: articleId }]);
  });

  it('an anonymous visitor is taken to sign-in, and the link survives the round trip', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi(articleRoutes);
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp(`/apprendre/articles/${articleId}`);
    await user.click(await screen.findByRole('link', { name: /Un cas différent chez vous/ }));
    const invite = await screen.findByRole('link', {
      name: 'Se connecter pour publier',
    });
    expect(screen.queryByRole('textbox', { name: 'Titre' })).not.toBeInTheDocument();
    await user.click(invite);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/connexion');
    });
    expect(router.state.location.search).toMatchObject({
      next: `/solve?link=article:${articleId}`,
    });
    expect(callsTo(fetchMock, 'POST /questions')).toHaveLength(0);
  });
});
