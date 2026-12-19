import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/api';
import { renderApp, setLanguages } from '../test/render';

describe('Brand', () => {
  it('is the ribbons followed by « Open Stack » as text, without the old image', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/connexion');
    const home = await screen.findByRole('link', { name: 'Open Stack, accueil' });
    expect(home).toHaveAttribute('href', '/');
    expect(within(home).getByText('Open Stack')).toBeVisible();
    expect(home.querySelector('img')).toBeNull();
    expect(home.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
