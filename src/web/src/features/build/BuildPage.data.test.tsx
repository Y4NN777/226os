import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { callsTo, mockApi } from '../../test/api';
import { renderApp, setLanguages } from '../../test/render';
import { selectOption } from '../../test/select';
import { page, project } from './testFixtures';

const second = project({
  id: 'e0000000-0000-4000-8000-000000000002',
  name: 'sahel-docs',
  technologies: [],
  open_needs_count: 0,
});

function lastParams(fetchMock: ReturnType<typeof mockApi>) {
  const calls = callsTo(fetchMock, 'GET /projects');
  return new URL(calls[calls.length - 1]?.url ?? 'http://x').searchParams;
}

const pickCountry = (option: string) =>
  selectOption(screen.getByRole('button', { name: /^Pays/ }), option);

/** The sentence above the projects, its figures included. */
const summary = () => document.querySelector('.build-summary')?.textContent;

describe('BuildPage count', () => {
  it('counts every project from the total, not only the loaded ones', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project(), second], 'cur-2', 12) });
    await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    expect(summary()).toBe('12 projets');
  });

  it('says « 1 projet » and « 1 demande ouverte » in the singular', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project()]) });
    await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    expect(summary()).toBe('1 projet, 1 demande ouverte');
  });

  it('counts in English', async () => {
    setLanguages(['en-US']);
    mockApi({
      'GET /projects': () =>
        page([project({ country_code: 'BF' }), { ...second, country_code: 'SN' }], null, 2),
    });
    await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    expect(summary()).toBe('2 projects in 2 countries, 1 open request');
  });
});

describe('BuildPage URL parameters', () => {
  it('reads every filter and the sort from the address', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    await renderApp('/build?q=sms&open=true&stage=active&country=BF&sort=needs');
    await screen.findByRole('link', { name: 'kora-sdk' });
    const params = lastParams(fetchMock);
    expect(params.get('q')).toBe('sms');
    expect(params.get('open_needs')).toBe('true');
    expect(params.get('stage')).toBe('active');
    expect(params.get('country')).toBe('BF');
    expect(params.get('sort')).toBe('needs');
  });

  it('sends no sort by default', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    expect(lastParams(fetchMock).has('sort')).toBe(false);
  });

  it('puts the country in the address and asks the server for it', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    const { router } = await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    await pickCountry('Sénégal');
    await waitFor(() => {
      expect(lastParams(fetchMock).get('country')).toBe('SN');
    });
    expect(router.state.location.search).toMatchObject({ country: 'SN' });
  });

  it('keeps the rest of the address when the name is searched', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({ 'GET /projects': () => page([project()]) });
    const { router } = await renderApp('/build?open=true');
    await screen.findByRole('link', { name: 'kora-sdk' });
    const user = userEvent.setup({ delay: null });
    await user.type(screen.getByRole('searchbox', { name: 'Rechercher un projet' }), 'sms{Enter}');
    await waitFor(() => {
      expect(lastParams(fetchMock).get('q')).toBe('sms');
    });
    expect(lastParams(fetchMock).get('open_needs')).toBe('true');
    expect(router.state.location.search).toMatchObject({ q: 'sms', open: true });
  });

  it('restarts at the first page when a filter changes, never with the old cursor', async () => {
    setLanguages(['fr-FR']);
    const fetchMock = mockApi({
      'GET /projects': (request) =>
        new URL(request.url).searchParams.get('cursor') === 'cur-2'
          ? page([second], null, 3)
          : page([project()], 'cur-2', 3),
    });
    const user = userEvent.setup({ delay: null });
    await renderApp('/build');
    await screen.findByRole('link', { name: 'kora-sdk' });
    await user.click(screen.getByRole('button', { name: 'Afficher plus' }));
    await screen.findByRole('link', { name: 'sahel-docs' });
    await pickCountry('Sénégal');
    await waitFor(() => {
      expect(lastParams(fetchMock).get('country')).toBe('SN');
    });
    expect(lastParams(fetchMock).has('cursor')).toBe(false);
  });

  it('clears the stage, the country and the sort with the reset button', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project()]) });
    const { router } = await renderApp('/build?stage=active&country=BF&sort=needs');
    await screen.findByRole('link', { name: 'kora-sdk' });
    await userEvent
      .setup({ delay: null })
      .click(screen.getByRole('button', { name: 'Effacer les filtres' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });
});
