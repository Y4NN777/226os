import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { renderApp, setLanguages } from '../../test/render';
import { CONSENT_KEY, getConsent, refuseAll, saveConsent } from './consent';

const card = { name: 'Vos données, votre choix' };

async function open(path = '/parametres') {
  mockApi();
  stubDialog();
  const view = await renderApp(path);
  await screen.findByRole('heading', { level: 1 });
  return { ...view, user: userEvent.setup({ delay: null }) };
}

describe('the cookie card', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
  });

  it.each(['/', '/parametres', '/connexion'])(
    'asks on %s, and stores nothing first',
    async (path) => {
      await open(path);
      expect(screen.getByRole('region', card)).toBeInTheDocument();
      expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    },
  );

  it('makes refusing exactly as visible as accepting, refusing first', async () => {
    await open();
    const region = within(screen.getByRole('region', card));
    const [refuse, accept, choose] = region.getAllByRole('button');
    expect(refuse).toHaveAccessibleName('Tout refuser');
    expect(accept).toHaveAccessibleName('Tout accepter');
    expect(choose).toHaveAccessibleName('Choisir');
    expect(refuse?.className).toBe(accept?.className);
    expect(region.getByRole('link', { name: 'En savoir plus' })).toHaveAttribute(
      'href',
      '/cookies',
    );
  });

  it.each([
    ['Tout refuser', false],
    ['Tout accepter', true],
  ])('records « %s » and leaves', async (name, value) => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name }));
    expect(getConsent()).toMatchObject({ audience: value, feed: value });
    expect(screen.queryByRole('region', card)).toBeNull();
    expect(screen.getByText('Choix enregistré')).toBeInTheDocument();
  });

  it('does not ask again while the choice holds', async () => {
    refuseAll();
    await open();
    expect(screen.queryByRole('region', card)).toBeNull();
  });

  it('offers one switch per purpose, off by default, and saves each one', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Choisir' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Choisir les cookies' }));
    expect(dialog.getByText('Toujours actifs')).toBeInTheDocument();
    const audience = dialog.getByRole('switch', { name: 'Mesure d’audience' });
    const feed = dialog.getByRole('switch', { name: 'Fil à votre goût' });
    expect(audience).not.toBeChecked();
    expect(feed).not.toBeChecked();
    await user.click(feed);
    await user.click(dialog.getByRole('button', { name: 'Enregistrer mon choix' }));
    expect(getConsent()).toMatchObject({ audience: false, feed: true });
    expect(screen.queryByRole('region', card)).toBeNull();
  });

  it('changes nothing when the dialog is cancelled', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Choisir' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Choisir les cookies' }));
    await user.click(dialog.getByRole('switch', { name: 'Fil à votre goût' }));
    await user.click(dialog.getByRole('button', { name: 'Annuler' }));
    expect(getConsent()).toBeNull();
    expect(screen.getByRole('region', card)).toBeInTheDocument();
  });

  it.each(['/parametres', '/connexion'])(
    'opens the choice again from the footer of %s',
    async (path) => {
      saveConsent({ audience: false, feed: true });
      const { user } = await open(path);
      const footer = within(screen.getByRole('contentinfo'));
      await user.click(footer.getByRole('button', { name: 'Choisir les cookies' }));
      const dialog = within(await screen.findByRole('dialog', { name: 'Choisir les cookies' }));
      const feed = dialog.getByRole('switch', { name: 'Fil à votre goût' });
      expect(feed).toBeChecked();
      await user.click(feed);
      await user.click(dialog.getByRole('button', { name: 'Enregistrer mon choix' }));
      await waitFor(() => {
        expect(getConsent()).toMatchObject({ feed: false });
      });
    },
  );
});
