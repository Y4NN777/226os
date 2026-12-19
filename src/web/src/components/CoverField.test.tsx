import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Cover } from '../features/landing/weave';
import { renderWithProviders, setLanguages } from '../test/render';
import { CoverField } from './CoverField';

const user = userEvent.setup({ delay: null });
let sent: (Cover | null)[] = [];

function Form({ initial = null, ...rest }: { initial?: Cover | null; fallback?: boolean }) {
  const [cover, setCover] = useState(initial);
  return (
    <CoverField
      name="kora-sdk"
      subjects={['code']}
      width={640}
      height={320}
      value={cover}
      onChange={(next) => {
        sent.push(next);
        setCover(next);
      }}
      {...(rest.fallback ? { fallback: <i data-testid="beads" /> } : {})}
    />
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const cloths = () => screen.getAllByRole('button', { name: /^Tissu \d+$/ });
const pressed = () =>
  screen
    .getAllByRole('button')
    .filter((one) => one.getAttribute('aria-pressed') === 'true')
    .map((one) => one.getAttribute('aria-label'));
const preview = (root: HTMLElement) =>
  root.querySelector('.cover-preview')?.innerHTML.replace(/weave-[\w-]+/g, '');

beforeEach(() => {
  setLanguages(['fr-FR']);
  sent = [];
});

describe('CoverField', () => {
  it('is one button until it is asked for, and says whether it is open', async () => {
    renderWithProviders(<Form />);
    const group = within(screen.getByRole('group', { name: 'Couverture' }));
    expect(group.getAllByRole('button')).toHaveLength(1);
    const toggle = group.getByRole('button', { name: 'Changer' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAccessibleName('Terminé');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(toggle.getAttribute('aria-controls') ?? '')).toBeVisible();
    expect(cloths()).toHaveLength(6);
    expect(
      within(screen.getByRole('group', { name: 'Couleur' })).getAllByRole('button'),
    ).toHaveLength(12);
    // Nothing is chosen yet: the first cloth is the one the content already has, and nothing can be undone.
    expect(pressed()).toEqual(['Tissu 1']);
    expect(screen.queryByRole('button', { name: 'Par défaut' })).toBeNull();
    await user.click(toggle);
    expect(group.getAllByRole('button')).toHaveLength(1);
    expect(sent).toEqual([]);
  });

  it('shows a cloth and a colour at once, each kept when the other changes', async () => {
    const { container } = renderWithProviders(<Form />);
    const own = preview(container);
    await user.click(button('Changer'));
    await user.click(button('Tissu 4'));
    const other = preview(container);
    expect(other).not.toBe(own);
    expect(button('Tissu 4')).toHaveFocus();
    await user.click(button('Données'));
    expect(preview(container)).not.toBe(other);
    expect(container.querySelector('.cover-preview [fill="#1d6a8a"]')).not.toBeNull();
    await user.click(button('Tissu 2'));
    expect(sent).toEqual([
      { variant: 3 },
      { variant: 3, family: 'data' },
      { variant: 1, family: 'data' },
    ]);
    expect(pressed()).toEqual(['Tissu 2', 'Données']);
    // Pressed again, a colour is released: the subjects of the content colour the cloth.
    await user.click(button('Données'));
    expect(sent.at(-1)).toEqual({ variant: 1 });
  });

  it('keeps the own cloth when only a colour is chosen', async () => {
    renderWithProviders(<Form />);
    await user.click(button('Changer'));
    await user.click(button('Agents'));
    expect(sent).toEqual([{ variant: 0, family: 'agents' }]);
  });

  it('offers other cloths from the keyboard, and goes back to none', async () => {
    const { container } = renderWithProviders(<Form />);
    const own = preview(container);
    button('Changer').focus();
    await user.keyboard('{Enter}');
    button('D’autres tissus').focus();
    await user.keyboard('{Enter}');
    expect(button('Tissu 7')).toHaveFocus();
    await user.keyboard(' ');
    expect(sent).toEqual([{ variant: 6 }]);
    await user.click(button('Par défaut'));
    expect(sent.at(-1)).toBeNull();
    expect(preview(container)).toBe(own);
    // The button that was pressed is gone: the focus does not fall out of the form.
    expect(button('Terminé')).toHaveFocus();
    expect(pressed()).toEqual(['Tissu 1']);
  });

  it('opens on the chosen cloth, and never offers one the server would refuse', async () => {
    renderWithProviders(<Form initial={{ variant: 997 }} />);
    await user.click(button('Changer'));
    expect(pressed()).toEqual(['Tissu 998']);
    expect(cloths().at(-1)).toHaveAccessibleName('Tissu 1000');
    await user.click(button('D’autres tissus'));
    expect(cloths()[0]).toHaveAccessibleName('Tissu 1');
  });

  it('shows what the content has of its own as long as nothing is chosen', async () => {
    renderWithProviders(<Form fallback />);
    expect(screen.getByTestId('beads')).toBeInTheDocument();
    await user.click(button('Changer'));
    expect(pressed()).toEqual([]);
    await user.click(button('Tissu 1'));
    expect(screen.queryByTestId('beads')).toBeNull();
    expect(sent).toEqual([{ variant: 0 }]);
  });
});
