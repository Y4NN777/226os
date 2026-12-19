import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/api';
import { renderApp, setLanguages } from '../test/render';

describe('AuthLayout', () => {
  it('shows the Open Stack logo, linking home, above the account card', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/connexion');
    const main = await screen.findByRole('main');
    const home = within(main).getByRole('link', { name: 'Open Stack, accueil' });
    expect(home).toHaveAttribute('href', '/');
    // The ribbons and the name as text (mockup `logo`), not an image.
    expect(home.textContent).toBe('Open Stack');
    // Logo first, then the card with the page's one h1.
    const heading = within(main).getByRole('heading', { level: 1 });
    expect(Boolean(home.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    );
  });

  it('draws the first ribbon in the text colour, so the logo follows the dark theme', async () => {
    setLanguages(['fr-FR']);
    localStorage.setItem('226os.theme', 'dark');
    mockApi();
    await renderApp('/connexion');
    const home = await screen.findByRole('link', { name: 'Open Stack, accueil' });
    expect(home.querySelector('path')).toHaveAttribute('fill', 'currentColor');
  });

  it('links to no placeholder page under the card', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/connexion');
    const main = await screen.findByRole('main');
    await within(main).findByRole('heading', { level: 1 });
    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href') ?? '').not.toMatch(/example\.org/);
    }
  });
});
