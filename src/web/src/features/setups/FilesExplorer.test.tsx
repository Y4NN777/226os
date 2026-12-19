import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/api';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import { readImport } from './readImport';
import { setup, setupId } from './testFixtures';
import type { SetupFile } from './types';

const PAGE = `/connect/facons/${setupId}`;
const user = userEvent.setup({ delay: null });

const files: SetupFile[] = [
  { path: 'AGENTS.md', kind: 'rules', content: '# Nos règles\n\n**Relire** avant tout.' },
  {
    path: '.claude/agents/qa.md',
    kind: 'agents',
    content:
      '---\nname: qa\ndescription: Relit le travail\nmodel: opus\ntools: Read\nhooks:\n  Stop: x\n---\n<img src=x onerror=alert(1)> **QA**',
  },
  { path: '.claude/agents/lead.md', kind: 'agents', content: 'Lead' },
  { path: 'skills/review/SKILL.md', kind: 'skills', content: 'Review' },
  { path: 'skills/review/refs/list.md', kind: 'other', content: 'A list' },
  { path: 'hooks/check.py', kind: 'hooks', content: 'print("ok")' },
];

async function open(search = '', its: SetupFile[] = files) {
  mockApi({
    [`GET /setups/${setupId}`]: () => jsonResponse(setup({ files: its, file_count: its.length })),
  });
  const view = await renderApp(`${PAGE}${search}`);
  const explorer = await screen.findByRole('region', { name: 'Les fichiers' });
  const tree = within(explorer).getByRole('navigation', { name: 'Fichiers' });
  const press = (name: string | RegExp) =>
    user.click(within(explorer).getByRole('button', { name }));
  return { ...view, explorer, tree, press };
}
const names = (tree: HTMLElement) =>
  within(tree)
    .getAllByRole('button')
    .map((button) => button.textContent);
const reader = (path: string) => screen.findByRole('region', { name: path });

/** Keeps what the page hands to the browser: the name and the content of each file. */
function catchDownloads() {
  const saved: { name: string; blob: Blob }[] = [];
  let blob = new Blob();
  Object.assign(URL, {
    createObjectURL: (given: Blob) => {
      blob = given;
      return 'blob:x';
    },
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, blob });
  });
  return saved;
}

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('the files of a setup', () => {
  it('opens the first one, in a tree by kind with counts', async () => {
    const { explorer, tree } = await open();
    expect(explorer).toHaveTextContent('6 fichiers · 187 o · à lire avant de s’en servir');
    expect(names(tree)).toEqual(['Règles1', 'AGENTS.md', 'Agents2', 'Skills1', 'Hooks1']);
    const body = await reader('AGENTS.md');
    expect(within(body).getByRole('heading', { name: 'Nos règles' })).toBeVisible();
    expect(within(tree).getByRole('button', { name: 'AGENTS.md' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(screen.queryByText('Lead')).toBeNull();
  });

  it('folds a group, all of them, and opens them again', async () => {
    const { tree, press } = await open();
    await press(/^Agents/);
    const group = within(tree).getByRole('button', { name: /^Agents/ });
    expect(group).toHaveAttribute('aria-expanded', 'true');
    expect(group).toHaveFocus();
    expect(names(tree)).toContain('lead');
    await press('Tout réduire');
    expect(names(tree)).toEqual(['Règles1', 'Agents2', 'Skills1', 'Hooks1']);
    expect(await reader('AGENTS.md')).toBeVisible();
    await press('Tout ouvrir');
    expect(names(tree)).toContain('review');
    expect(names(tree)).not.toContain('list.md');
  });

  it('puts the open file in the address, and the back button returns to the one before', async () => {
    const { router, tree, press } = await open();
    await press(/^Agents/);
    await press('lead');
    expect(await reader('.claude/agents/lead.md')).toHaveTextContent('Lead');
    expect(router.state.location.search).toEqual({ file: '.claude/agents/lead.md' });
    expect(within(tree).getByRole('button', { name: 'lead' })).toHaveFocus();
    router.history.back();
    expect(await reader('AGENTS.md')).toBeVisible();
    expect(screen.queryByRole('region', { name: '.claude/agents/lead.md' })).toBeNull();
  });

  it('opens from a link, attached file included, with its group and its skill', async () => {
    const { tree } = await open('?file=skills/review/refs/list.md');
    expect(await reader('skills/review/refs/list.md')).toHaveTextContent('A list');
    expect(names(tree)).toEqual(['Règles1', 'Agents2', 'Skills1', 'review', 'list.md', 'Hooks1']);
    expect(within(tree).getByRole('button', { name: 'review' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('closes the file and gives the focus back to its line, or to its skill', async () => {
    const { router, tree, press } = await open('?file=skills/review/refs/list.md');
    await press('Fermer ce fichier');
    expect(await screen.findByText('Choisissez un fichier pour le lire.')).toBeVisible();
    expect(router.state.location.search).toEqual({ file: '' });
    expect(within(tree).getByRole('button', { name: 'review' })).toHaveFocus();
    await press('review');
    await reader('skills/review/SKILL.md');
    await press('Fermer ce fichier');
    await waitFor(() => {
      expect(within(tree).getByRole('button', { name: 'review' })).toHaveFocus();
    });
  });

  it('says when the file of a link is gone', async () => {
    await open('?file=old.md');
    expect(screen.getByText('Ce fichier n’est plus là. Choisissez-en un autre.')).toBeVisible();
  });

  it('turns the front matter into a heading, and shows the same file as plain text', async () => {
    const { press, explorer } = await open('?file=.claude/agents/qa.md');
    const body = await reader('.claude/agents/qa.md');
    expect(within(body).getByRole('heading', { name: 'qa' })).toBeVisible();
    expect(body).toHaveTextContent('Relit le travail');
    expect(body).toHaveTextContent('Modèle : opus');
    expect(body).toHaveTextContent('Outils : Read');
    expect(body).toHaveTextContent('À voir dans « Texte » : hooks');
    expect(body.querySelector('strong')).toHaveTextContent('QA');
    expect(body).toHaveTextContent('<img src=x onerror=alert(1)>');
    expect(explorer.querySelector('img')).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Texte' }));
    expect(body.textContent).toBe(files[1]?.content);
    await press(/^Hooks/);
    await press('check.py');
    expect(await reader('hooks/check.py')).toHaveTextContent('print("ok")');
    expect(screen.queryByRole('radio', { name: 'Texte' })).toBeNull();
  });

  it('copies a file, and says when the browser refuses', async () => {
    const { press } = await open();
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    await press('Copier ce fichier');
    expect(write).toHaveBeenCalledWith(files[0]?.content);
    expect(await screen.findByText('Copié')).toBeVisible();
    write.mockRejectedValueOnce(new Error('denied'));
    await press('Copier ce fichier');
    expect(await screen.findByText('Copie refusée par le navigateur')).toBeVisible();
  });

  it('downloads one file under its name, or all of them in a zip that reads back', async () => {
    const saved = catchDownloads();
    const { press } = await open('?file=.claude/agents/lead.md');
    await press('Télécharger ce fichier');
    await press('Tout télécharger');
    expect(await screen.findByText('Zip prêt')).toBeVisible();
    expect(saved.map(({ name }) => name)).toEqual([
      'lead.md',
      'un-agent-relit-une-personne-decide.zip',
    ]);
    const zip = new File([saved[1]?.blob ?? ''], 'x.zip');
    const { kept } = await readImport([zip]);
    expect(new Map(kept.map(({ path, content }) => [path, content]))).toEqual(
      new Map(files.map(({ path, content }) => [path, content])),
    );
  });

  it('brings the reader into view when it is under the tree', async () => {
    const scroll = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value: scroll,
    });
    const { press } = await open();
    await press(/^Agents/);
    await press('lead');
    await reader('.claude/agents/lead.md');
    expect(scroll).not.toHaveBeenCalled();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('767'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    await press('qa');
    await reader('.claude/agents/qa.md');
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
  });
});
