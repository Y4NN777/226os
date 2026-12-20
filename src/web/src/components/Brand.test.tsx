import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../test/api';
import { renderApp, setLanguages } from '../test/render';

describe('Brand', () => {
  it('is the woven mark followed by « Tiseo » as text, without the old image', async () => {
    setLanguages(['fr-FR']);
    mockApi();
    await renderApp('/connexion');
    const home = await screen.findByRole('link', { name: 'Tiseo, accueil' });
    expect(home).toHaveAttribute('href', '/');
    expect(within(home).getByText('Tiseo')).toBeVisible();
    expect(home.querySelector('img')).toBeNull();
    expect(home.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});
