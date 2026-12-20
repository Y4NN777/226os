import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api';
import { renderApp, setLanguages } from '../../test/render';
import { pick } from './sources';

async function open(search = '', languages = ['fr-FR'], title = 'Où s’informer') {
  setLanguages(languages);
  const fetchMock = mockApi({});
  const view = await renderApp(`/apprendre/ou-s-informer${search}`);
  await screen.findByRole('heading', { level: 1, name: title });
  return { ...view, fetchMock, user: userEvent.setup({ delay: null }) };
}
const sections = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

afterEach(() => {
  localStorage.clear();
});

describe('« Où s’informer »', () => {
  it('links to the home page of a site, says what is there, and sends nothing to it', async () => {
    const { fetchMock } = await open('?metier=africa');
    const list = within(screen.getByRole('list', { name: 'Numérique en Afrique' }));
    const link = list.getByRole('link', { name: /^LeFaso\.net/ });
    expect(link).toHaveAttribute('href', 'https://lefaso.net/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    const row = link.closest('li');
    expect(row).toHaveTextContent('L’actualité du Burkina Faso, avec une rubrique');
    expect(row).toHaveTextContent('Burkina Faso');
    const hosts = fetchMock.mock.calls.map(
      ([input]) =>
        new URL(input instanceof Request ? input.url : String(input), location.href).host,
    );
    expect(new Set(hosts)).toEqual(new Set([location.host]));
  });

  it('filters by profession and language, and keeps both in the address', async () => {
    const { user, router } = await open();
    const trades = within(screen.getByRole('navigation', { name: 'Métier' }));
    await user.click(trades.getByRole('link', { name: 'Sécurité' }));
    expect(screen.getByText(/^Des sites à lire, par métier/)).toBeInTheDocument();
    expect(sections()).toEqual(['Sécurité']);
    await user.click(
      within(screen.getByRole('navigation', { name: 'Langue' })).getByRole('link', {
        name: 'Français',
      }),
    );
    expect(router.state.location.search).toEqual({ metier: 'security', langue: 'fr' });
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(
      pick({ profession: 'security', lang: 'fr' }).length,
    );
    expect(trades.getByRole('link', { name: 'Sécurité' })).toHaveAttribute('aria-current', 'true');
  });

  it('starts with the profession chosen on this device', async () => {
    localStorage.setItem('tiseo.trade', 'mobile');
    await open();
    expect(sections()[0]).toBe('Mobile');
  });

  it('opens the form that shares a reading, with the theme chosen', async () => {
    await open('?metier=mobile');
    expect(screen.getByRole('link', { name: 'Partager une lecture de Kotlin' })).toHaveAttribute(
      'href',
      '/apprendre/a-suivre?theme=mobile&partager=oui',
    );
  });

  it('leaves the theme open when the profession has none', async () => {
    await open('?metier=architecture');
    expect(
      screen.getByRole('link', { name: 'Partager une lecture de Martin Fowler' }),
    ).toHaveAttribute('href', '/apprendre/a-suivre?partager=oui');
  });

  it('speaks English', async () => {
    await open('?metier=web', ['en-GB'], 'Where to read');
    expect(screen.getByText('Video tutorials and courses on web development.')).toBeInTheDocument();
  });

  it.each([
    ['/apprendre', 'Développer à l’ère des agents'],
    ['/apprendre/a-suivre', 'À suivre'],
  ])('is linked from %s', async (from, title) => {
    setLanguages(['fr-FR']);
    mockApi({});
    await renderApp(from);
    await screen.findByRole('heading', { level: 1, name: title });
    expect(screen.getByRole('link', { name: 'Où s’informer' })).toHaveAttribute(
      'href',
      '/apprendre/ou-s-informer',
    );
  });
});
