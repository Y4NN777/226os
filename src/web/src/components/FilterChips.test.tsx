import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { FilterChips } from './FilterChips';

describe('FilterChips', () => {
  it('says which choice is on, and hands back the one that is pressed', async () => {
    setLanguages(['fr-FR']);
    const onChange = vi.fn();
    renderWithProviders(
      <FilterChips
        label="Angle"
        value={undefined}
        onChange={onChange}
        chips={[
          { value: undefined, label: 'Tout' },
          { value: 'article', label: 'Comprendre' },
        ]}
      />,
    );
    const group = screen.getByRole('group', { name: 'Angle' });
    expect(within(group).getByRole('button', { name: 'Tout' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const other = within(group).getByRole('button', { name: 'Comprendre' });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    await userEvent.setup({ delay: null }).click(other);
    expect(onChange).toHaveBeenCalledExactlyOnceWith('article');
  });
});
