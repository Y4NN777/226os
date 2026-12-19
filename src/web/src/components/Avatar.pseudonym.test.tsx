import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../test/render';
import { Avatar } from './Avatar';

describe('Avatar of a pseudonym', () => {
  it('takes the initials of both halves', () => {
    const { container } = renderWithProviders(<Avatar name="traore_dev" />);
    // Astryx draws the initials with CSS, from a custom property of the avatar.
    expect(container.innerHTML).toMatch(/&quot;TD&quot;/);
  });

  it('keeps the whole pseudonym as its accessible name when it stands alone', () => {
    renderWithProviders(<Avatar name="traore_dev" isDecorative={false} />);
    expect(screen.getByRole('img', { name: 'traore_dev' })).toBeInTheDocument();
  });
});
