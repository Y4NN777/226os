import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWithProviders, setLanguages } from '../test/render';
import { MarkdownField } from './MarkdownField';

function setup(initial = '', status?: { type: 'error'; message: string }) {
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <MarkdownField
        label="Votre question"
        rows={6}
        value={value}
        onChange={setValue}
        {...(status ? { status } : {})}
      />
    );
  }
  renderWithProviders(<Host />);
  return {
    user: userEvent.setup({ delay: null }),
    field: screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Votre question' }),
  };
}

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('MarkdownField', () => {
  it('wraps the selection in bold or code, and keeps the focus in the text', async () => {
    const { user, field } = setup('un mot');
    field.setSelectionRange(3, 6);
    await user.click(screen.getByRole('button', { name: 'Gras' }));
    expect(field).toHaveValue('un **mot**');
    expect(field).toHaveFocus();
    field.setSelectionRange(0, 2);
    await user.click(screen.getByRole('button', { name: 'Code' }));
    expect(field).toHaveValue('`un` **mot**');
  });

  it('turns the selected lines into a list', async () => {
    const { user, field } = setup('lire\nvérifier');
    field.setSelectionRange(0, field.value.length);
    await user.click(screen.getByRole('button', { name: 'Liste' }));
    expect(field).toHaveValue('- lire\n- vérifier');
  });

  it('opens a code block on its own lines, with the caret inside', async () => {
    const { user, field } = setup('Voici :');
    field.setSelectionRange(7, 7);
    await user.click(screen.getByRole('button', { name: 'Bloc de code' }));
    expect(field).toHaveValue('Voici :\n```\n\n```\n');
    await user.keyboard('x');
    expect(field).toHaveValue('Voici :\n```\nx\n```\n');
  });

  it('fences pasted code with its language', async () => {
    const { user, field } = setup('');
    await user.click(field);
    await user.paste('def main():\n    return 1\n');
    expect(field).toHaveValue('```python\ndef main():\n    return 1\n```\n');
  });

  it('leaves pasted prose, and code pasted inside a block, as they are', async () => {
    const { user, field } = setup('```\n');
    await user.click(field);
    await user.paste('def main():\n    return 1');
    expect(field).toHaveValue('```\ndef main():\n    return 1');
    await user.clear(field);
    await user.paste('Bonjour,\nmerci.');
    expect(field).toHaveValue('Bonjour,\nmerci.');
  });

  it('previews the rendered text, then gives the text back', async () => {
    const { user } = setup('Un **mot** et <script>alert(1)</script>');
    await user.click(screen.getByRole('button', { name: 'Aperçu' }));
    const preview = screen.getByRole('region', { name: 'Aperçu\u00A0: Votre question' });
    expect(preview.querySelector('strong')).toHaveTextContent('mot');
    expect(preview.querySelector('script')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gras' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Écrire' }));
    expect(screen.getByRole('textbox', { name: 'Votre question' })).toHaveFocus();
  });

  it('says when there is nothing to preview', async () => {
    const { user } = setup('  ');
    await user.click(screen.getByRole('button', { name: 'Aperçu' }));
    expect(screen.getByText('Aucun texte à afficher.')).toBeVisible();
  });

  it('goes back to the text when an error arrives during the preview', async () => {
    const props = { label: 'Votre question', rows: 6, value: '', onChange: () => undefined };
    function Host() {
      const [failed, setFailed] = useState(false);
      return (
        <>
          <MarkdownField
            {...props}
            {...(failed ? { status: { type: 'error' as const, message: 'Trop court.' } } : {})}
          />
          <button
            type="button"
            onClick={() => {
              setFailed(true);
            }}
          >
            Publier
          </button>
        </>
      );
    }
    renderWithProviders(<Host />);
    await userEvent.click(screen.getByRole('button', { name: 'Aperçu' }));
    await userEvent.click(screen.getByRole('button', { name: 'Publier' }));
    expect(screen.getByRole('textbox', { name: 'Votre question' })).toBeInvalid();
    expect(screen.getAllByText('Trop court.')[0]).toBeVisible();
  });

  it('shows the error on the text', () => {
    const { field } = setup('', { type: 'error', message: 'Écrivez votre question.' });
    expect(field).toBeInvalid();
    expect(screen.getByText('Écrivez votre question.')).toBeVisible();
  });
});
