import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '../../i18n/I18nProvider';
import { renderWithProviders, setLanguages } from '../../test/render';
import { refuseAll } from '../consent/consent';
import { useConsentDecided } from '../consent/useConsent';
import { LegalFooterItems } from './LegalLinks';

describe('what another footer takes from the legal pages', () => {
  it('gives the links and the button as direct children of its row', () => {
    setLanguages(['fr-FR']);
    renderWithProviders(
      <div data-testid="row">
        <LegalFooterItems />
      </div>,
    );
    const row = screen.getByTestId('row');
    const names = ['Aide', 'Confidentialité', 'Conditions', 'Cookies', 'Choisir les cookies'];
    expect([...row.children].map((child) => child.textContent)).toEqual(names);
    expect(screen.getByRole('link', { name: 'Cookies' })).toHaveAttribute('href', '/cookies');
    expect(screen.getByRole('button', { name: 'Choisir les cookies' })).toBeInTheDocument();
  });

  it('says whether the cookie choice is made, and follows it', () => {
    function Probe() {
      return <p>{String(useConsentDecided())}</p>;
    }
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByText('false')).toBeInTheDocument();
    act(refuseAll);
    expect(screen.getByText('true')).toBeInTheDocument();
  });
});
