import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { TagField, toSlug } from './TagField';

const options = [
  { value: 'go', label: 'go' },
  { value: 'django', label: 'django' },
  { value: 'mobile-money', label: 'mobile-money' },
];

function setup(props: Partial<Parameters<typeof TagField>[0]> = {}, initial: string[] = []) {
  const onChange = vi.fn();
  const onBlur = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <TagField
          label="Étiquettes"
          options={options}
          max={5}
          normalize={toSlug}
          {...props}
          value={value}
          onBlur={onBlur}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
        <button type="button">Suite</button>
      </>
    );
  }
  renderWithProviders(<Host />);
  return {
    user: userEvent.setup({ delay: null }),
    field: screen.getByRole('combobox', { name: /Étiquettes/ }),
    onChange,
    onBlur,
  };
}

/** user-event keeps its own copy of the text, which the field's reset does not reach. */
function typeThenComma(field: HTMLElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
  fireEvent.keyDown(field, { key: ',' });
}

describe('TagField', () => {
  it('suggests the options and adds the one picked', async () => {
    const { user, field, onChange } = setup();
    await user.type(field, 'mobile');
    await user.click(await screen.findByRole('option', { name: /mobile-money/ }));
    expect(onChange).toHaveBeenLastCalledWith(['mobile-money']);
    expect(field).toHaveValue('');
  });

  it('puts the exact match first', async () => {
    const { user, field, onChange } = setup();
    await user.type(field, 'go');
    await screen.findAllByRole('option');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['go']);
  });

  it('takes a comma as the end of a tag, written the way the API wants it', () => {
    const { field, onChange } = setup();
    typeThenComma(field, 'Sécurité');
    typeThenComma(field, 'Mobile Money');
    expect(onChange).toHaveBeenLastCalledWith(['securite', 'mobile-money']);
    expect(field).toHaveValue('');
  });

  it('keeps what was typed when the field is left', async () => {
    const { user, field, onChange, onBlur } = setup();
    await user.type(field, 'webhook');
    await user.click(screen.getByRole('button', { name: 'Suite' }));
    expect(onChange).toHaveBeenLastCalledWith(['webhook']);
    expect(onBlur).toHaveBeenCalled();
  });

  it('splits a pasted list, without duplicates and up to the limit', () => {
    const { field, onChange } = setup({ max: 3 }, ['go']);
    fireEvent.paste(field, { clipboardData: { getData: () => 'go, a, b; c\nd' } });
    expect(onChange).toHaveBeenLastCalledWith(['go', 'a', 'b']);
  });

  it('refuses a value outside the options when it is a closed list', async () => {
    const { user, field, onChange } = setup({ isClosed: true });
    typeThenComma(field, 'cobol');
    await user.click(screen.getByRole('button', { name: 'Suite' }));
    expect(onChange).not.toHaveBeenCalled();
    typeThenComma(field, 'Django');
    expect(onChange).toHaveBeenLastCalledWith(['django']);
  });

  it('matches a closed list by its label and shows the label of the value', () => {
    const languages = [{ value: 'mos', label: 'Mooré' }];
    const { field, onChange } = setup({ isClosed: true, options: languages });
    typeThenComma(field, 'moore');
    expect(onChange).toHaveBeenLastCalledWith(['mos']);
    expect(screen.getByText('Mooré')).toBeVisible();
  });

  it('removes a tag by its button, and the last one with Backspace', async () => {
    const { user, field, onChange } = setup({}, ['go', 'django']);
    await user.click(screen.getByRole('button', { name: / go$/ }));
    expect(onChange).toHaveBeenLastCalledWith(['django']);
    await user.click(field);
    await user.keyboard('{Backspace}');
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('marks the field invalid with its message', () => {
    const { field } = setup({ status: { type: 'error', message: 'De 1 à 5 étiquettes.' } });
    expect(field).toBeInvalid();
    expect(screen.getByText('De 1 à 5 étiquettes.')).toBeVisible();
  });
});

describe('in French', () => {
  it('offers to add an unknown tag in French', async () => {
    setLanguages(['fr-FR']);
    const { user, field } = setup();
    await user.type(field, 'htmx');
    expect(await screen.findByRole('option', { name: 'Ajouter «\u00A0htmx\u00A0»' })).toBeVisible();
  });
});

describe('toSlug', () => {
  it.each([
    ['  C++ ', 'c++'],
    ['Node.js', 'node.js'],
    ['Sécurité réseau', 'securite-reseau'],
    ['#devops!', 'devops'],
  ])('%s becomes %s', (raw, slug) => {
    expect(toSlug(raw)).toBe(slug);
  });
});
