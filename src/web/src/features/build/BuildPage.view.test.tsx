import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api';
import { renderApp, setLanguages } from '../../test/render';
import { page, project } from './testFixtures';

const second = project({
  id: 'e0000000-0000-4000-8000-000000000002',
  name: 'sahel-docs',
  github_url: 'https://gitlab.com/sahel/sahel-docs',
  technologies: ['markdown'],
});

async function listOf() {
  await screen.findByRole('link', { name: 'kora-sdk' });
  return screen.getByRole('list', { name: 'Projets' });
}

describe('BuildPage cards', () => {
  it('shows each project as a card and a link, with its own woven cover', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project(), second]) });
    const { container } = await renderApp('/build');
    const list = await listOf();
    expect(list).toHaveClass('build-grid');
    expect(screen.getByRole('link', { name: 'kora-sdk' })).toHaveAttribute(
      'href',
      '/build/e0000000-0000-4000-8000-000000000001',
    );
    // Each project wears its own cloth, and nothing is loaded from another site.
    const covers = Array.from(list.querySelectorAll('.build-cover-card'));
    expect(covers).toHaveLength(2);
    expect(container.querySelector('main img')).toBeNull();
    const cloth = (cover: Element | undefined) =>
      cover?.innerHTML.replace(/weave-[\w-]+/g, '') ?? '';
    expect(cloth(covers[0])).not.toBe(cloth(covers[1]));
  });

  it('keeps the choice made in this browser, and ignores the view of an old address', async () => {
    setLanguages(['fr-FR']);
    localStorage.setItem('226os.view.build', 'list');
    mockApi({ 'GET /projects': () => page([project()]) });
    await renderApp('/build?view=cards');
    expect(await listOf()).toHaveClass('ui-list');
    expect(screen.getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('counts the projects of each technology once they are all on the page, and filters by one', async () => {
    setLanguages(['fr-FR']);
    const go = (n: number) =>
      project({
        id: `e0000000-0000-4000-8000-00000000000${String(n)}`,
        name: `projet-${String(n)}`,
        technologies: ['go'],
      });
    mockApi({ 'GET /projects': () => page([go(3), go(4)]) });
    const user = userEvent.setup({ delay: null });
    const { router } = await renderApp('/build');
    const choice = await screen.findByRole('button', { name: /^Go\s*2$/ });
    expect(choice).toHaveAttribute('aria-pressed', 'false');
    await user.click(choice);
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ technology: 'go' });
    });
  });

  it('gives no count while some projects are not loaded', async () => {
    setLanguages(['fr-FR']);
    mockApi({ 'GET /projects': () => page([project({ technologies: ['go'] })], 'cur-2', 9) });
    await renderApp('/build');
    expect(await screen.findByRole('button', { name: 'Go' })).toBeVisible();
  });
});
