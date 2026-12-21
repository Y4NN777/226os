import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { PersonLabel } from './PersonLabel';

const deleted = {
  id: '00000000-0000-0000-0000-000000000000',
  username: 'deleted-account',
  display_name: 'Membre supprimé',
  deleted: true,
};

const hidden = {
  id: '00000000-0000-0000-0000-000000000000',
  username: 'private-account',
  display_name: 'Profil privé',
  private: true,
};

describe('the author of a setup open to everybody, when their profile is hidden from the reader', () => {
  it('is their username without a link', () => {
    renderWithProviders(
      <PersonLabel person={{ ...hidden, username: 'awa', display_name: 'awa' }} />,
    );
    expect(screen.getByText('awa')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toContain('@');
  });
});

describe('the owner of a project, when their profile is hidden from the reader', () => {
  it.each([
    ['fr-FR', 'Profil privé'],
    ['en-US', 'Private profile'],
  ])('is words without a link in %s', (language, words) => {
    setLanguages([language]);
    renderWithProviders(<PersonLabel person={hidden} />);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toContain('private-account');
  });
});

describe('the author of something, once the account is deleted', () => {
  it.each([
    ['fr-FR', 'Membre supprimé'],
    ['en-US', 'Deleted member'],
  ])('is words without a link in %s', (language, words) => {
    setLanguages([language]);
    renderWithProviders(<PersonLabel person={deleted} />);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toContain('deleted-account');
  });
});
