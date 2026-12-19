import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi, problemResponse } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { page, setupId, summary } from './testFixtures';

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('the latest setups in Connect', () => {
  const people = () => jsonResponse({ items: [], next_cursor: null });

  it('come before the people, three at most, with a link to show one’s own', async () => {
    const fetchMock = mockApi({
      'GET /profiles': people,
      'GET /setups': () => page([1, 2, 3, 4].map((n) => summary({ id: `${setupId}${String(n)}` }))),
    });
    await renderApp('/connect');
    const section = await screen.findByRole('region', { name: 'Comment ils travaillent' });
    expect(within(section).getAllByRole('heading', { level: 3 })).toHaveLength(3);
    expect(within(section).getAllByRole('listitem')[0]).toHaveTextContent(
      /2 Agents1 Skill.*Données.*IA.*Claude Code, Jupyter.*kofi/,
    );
    expect(within(section).getByRole('link', { name: 'Montrer la mienne' })).toHaveAttribute(
      'href',
      '/connect/partager',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Les personnes' })).toBeVisible();
    expect(callsTo(fetchMock, 'GET /setups')[0]?.url).toContain('limit=3');
  });

  it.each([
    ['there is none', () => page([])],
    ['they cannot be read', () => problemResponse(500, 'INTERNAL_ERROR')],
  ])('leave only the invitation when %s', async (_, answer) => {
    mockApi({ 'GET /profiles': people, 'GET /setups': answer });
    await renderApp('/connect');
    expect(
      await screen.findByRole('link', { name: 'Montrer ma façon de travailler' }),
    ).toHaveAttribute('href', '/connect/partager');
    expect(screen.queryByText('Comment ils travaillent')).toBeNull();
    expect(screen.queryByText('Les personnes')).toBeNull();
    expect(screen.queryByText('Impossible de charger le contenu')).toBeNull();
  });
});
