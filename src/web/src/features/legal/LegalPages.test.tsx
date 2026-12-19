import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockApi } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { renderApp, setLanguages } from '../../test/render';
import { saveConsent } from '../consent/consent';

async function open(path: string, language = 'fr-FR') {
  setLanguages([language]);
  mockApi();
  stubDialog();
  await renderApp(path);
  return screen.findByRole('heading', { level: 1 });
}

describe('the legal pages', () => {
  it.each([
    ['/cookies', 'fr-FR', 'Cookies'],
    ['/confidentialite', 'fr-FR', 'Confidentialité'],
    ['/conditions', 'fr-FR', 'Conditions'],
    ['/cookies', 'en-US', 'Cookies'],
    ['/confidentialite', 'en-US', 'Privacy'],
    ['/conditions', 'en-US', 'Terms'],
  ])('%s in %s has its title and says it is a draft', async (path, language, title) => {
    expect(await open(path, language)).toHaveTextContent(title);
    await waitFor(() => {
      expect(document.title).toBe(`${title} · Open Stack`);
    });
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent(language === 'fr-FR' ? /juriste/ : /lawyer/);
  });

  it('says that no choice is made yet, then shows it with its date and changes it', async () => {
    await open('/cookies');
    const user = userEvent.setup({ delay: null });
    const choice = within(screen.getByRole('region', { name: 'Votre choix' }));
    expect(choice.getByText(/Rien de facultatif n’est actif/)).toBeInTheDocument();
    await user.click(choice.getByRole('button', { name: 'Modifier' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Choisir les cookies' }));
    await user.click(dialog.getByRole('switch', { name: 'Fil à votre goût' }));
    await user.click(dialog.getByRole('button', { name: 'Enregistrer mon choix' }));
    expect(choice.getByText(/^Fait le \d/)).toBeInTheDocument();
    expect(choice.getByText(/Mesure d’audience\s: refusée/)).toBeInTheDocument();
    expect(choice.getByText(/Fil à votre goût\s: accepté/)).toBeInTheDocument();
  });

  it('reads the stored choice in English', async () => {
    saveConsent({ audience: true, feed: false });
    await open('/cookies', 'en-US');
    const choice = within(screen.getByRole('region', { name: 'Your choice' }));
    expect(choice.getByText(/Audience measurement: accepted/)).toBeInTheDocument();
    expect(choice.getByText(/A feed to your taste: refused/)).toBeInTheDocument();
  });

  it('lists what is stored, and says that no audience tool is installed', async () => {
    await open('/cookies');
    const table = within(screen.getByRole('table'));
    expect(table.getByText('__Host-226os_session')).toBeInTheDocument();
    expect(table.getByText(/Aucun outil n’est installé/)).toBeInTheDocument();
    expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Nom',
      'À quoi il sert',
      'Type',
    ]);
  });

  it('promises neither an account export nor a deletion: the site does not do them', async () => {
    await open('/confidentialite');
    const main = document.body.textContent;
    expect(main).not.toMatch(/14 jours|téléchargez|supprimez votre compte/i);
    expect(main).toMatch(/À compléter/);
  });
});
