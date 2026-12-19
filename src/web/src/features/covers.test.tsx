import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { memberSession, mockApi } from '../test/api';
import { jsonResponse, renderApp, setLanguages } from '../test/render';
import { project } from './build/testFixtures';
import { article, articleId, summary } from './learn/testFixtures';

/** The colour of « Cartographie »: no content below has a subject of that family, only the cover its author chose. */
const CHOSEN = '[fill="#1a7a70"]';
const cover = { variant: 14, family: 'maps' } as const;

const routes = {
  'GET /projects': () =>
    jsonResponse({
      items: [project({ cover, country_code: 'BF' })],
      next_cursor: null,
      total: 1,
    }),
  'GET /learn/articles': () =>
    jsonResponse({
      items: [summary({ cover }), summary({ id: articleId.replace('1', '3'), cover })],
      next_cursor: null,
      total: 2,
    }),
  [`GET /learn/articles/${articleId}`]: () => jsonResponse(article({ cover })),
};

beforeEach(() => {
  setLanguages(['fr-FR']);
  localStorage.clear();
});

describe('a chosen cover', () => {
  it.each([
    ['the landing, on the card of a project', '/', '.lp-cover', false],
    ['the landing, on the card that travels around the map', '/', '.lp-map-card', false],
    ['the home, on the card of a project', '/', '.build-cover-card', true],
    ['the home, on the row of an article', '/', '.ui-row .thumb', true],
    ['Apprendre, on the first article', '/apprendre', '.thumb-large', false],
    ['Apprendre, on a row', '/apprendre', '.thumb', false],
    ['the article itself', `/apprendre/articles/${articleId}`, '.thumb-large.is-banner', false],
  ])('is worn on %s', async (_, path, place, isMember) => {
    mockApi({
      ...routes,
      ...(isMember ? { 'GET /auth/session': () => jsonResponse(memberSession) } : {}),
    });
    const { container } = await renderApp(path);
    await waitFor(() => {
      expect(container.querySelector(`${place} ${CHOSEN}`)).not.toBeNull();
    });
  });
});
