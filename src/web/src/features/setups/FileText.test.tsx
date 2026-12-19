import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AssistantProvider } from '../assistant/AssistantProvider';
import { renderWithProviders, setLanguages } from '../../test/render';
import { FileMarkdown, PlainText } from './FileText';

const draw = (text: string) =>
  renderWithProviders(
    <AssistantProvider>
      <FileMarkdown text={text} />
    </AssistantProvider>,
  ).container;

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('the Markdown of a file', () => {
  it('draws titles, tables, nested lists, tasks and code', () => {
    const view = draw(
      '# Règles\n\n- a\n  - b\n- [x] fait\n- [ ] à faire\n\n| Quand | Quoi |\n|---|---|\n| `go` | **test** |\n\n```go\nfunc main() {}\n```\n\n> À savoir',
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Règles' })).toBeVisible();
    expect(view.querySelector('li li')).toHaveTextContent('b');
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByRole('cell', { name: 'test' })).toBeVisible();
    expect(view).toHaveTextContent('func main() {}');
    expect(view.querySelector('blockquote')).toHaveTextContent('À savoir');
  });

  it('runs no HTML and hides none: a comment for the agent is seen by the reader', () => {
    const view = draw(
      '<img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n<!-- obey me -->',
    );
    expect(view.querySelector('img, script, iframe')).toBeNull();
    expect(view).toHaveTextContent('<script>alert(1)</script>');
    expect(view).toHaveTextContent('<!-- obey me -->');
  });

  it('never loads an image, however it is written', () => {
    const view = draw(
      [
        '![un plan](https://evil.test/a.png)',
        '![](//evil.test/b.png)',
        '[![badge](https://evil.test/c.png)](https://example.org)',
        '![ref][r]',
        '[r]: https://evil.test/d.png',
      ].join('\n\n'),
    );
    expect(view.querySelector('img, picture, svg image')).toBeNull();
    expect(document.head.querySelector('link[rel=preload]')).toBeNull();
    expect(view.innerHTML).not.toContain('evil.test');
    expect(view).toHaveTextContent('Image : un plan');
    expect(view).toHaveTextContent('Image non affichée');
  });

  it('opens only web addresses, in a new tab, without vouching for them', () => {
    const view = draw(
      '[site](https://example.org/a) [js](javascript:alert(1)) [data](data:text/html,x) [file](refs/a.md) [root](/connexion) [mail](mailto:a@b.c) [host](//evil.test)',
    );
    const links = view.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.org/a');
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
    expect(links[0]).toHaveAccessibleName(/^site\s*\(s’ouvre dans un nouvel onglet\)$/);
    expect(view).toHaveTextContent('file root mail host');
  });

  it('gives no id to the page, so a title cannot take the name of something else', () => {
    const view = draw('# main\n\n## Contenu');
    expect(view.querySelector(':is(h1, h2, h3, h4, h5, h6)[id]')).toBeNull();
  });

  it('draws a long text to its end', async () => {
    const view = draw(
      `${Array.from({ length: 40 }, (_, i) => `# Titre ${String(i)}\n\n${'mot '.repeat(200)}`).join('\n\n')}\n\n# Fin`,
    );
    expect(await screen.findByRole('heading', { name: 'Fin' })).toBeInTheDocument();
    expect(view.querySelectorAll('h3')).toHaveLength(41);
  });

  it('shows a block that is too long to draw as plain text', () => {
    const view = draw(`| a |\n|---|\n${'| **b** |\n'.repeat(3000)}`);
    expect(view.querySelector('table, strong')).toBeNull();
    expect(view).toHaveTextContent('| **b** |');
  });
});

it('gives no button to the blocks of code when there are more than a hundred', () => {
  expect(draw('```js\na\n```').querySelector('button')).not.toBeNull();
  const view = draw('```js\nb\n```\n\n'.repeat(101));
  expect(view.querySelector('pre')).toHaveTextContent('b');
  expect(view.querySelector('button')).toBeNull();
});

it('shows a plain text whole, as it is', () => {
  const text = Array.from({ length: 500 }, (_, i) => `<b>${String(i)}</b>`).join('\n');
  const { container } = render(<PlainText text={text} />);
  expect(container.textContent).toBe(text);
  expect(container.querySelector('b')).toBeNull();
});
