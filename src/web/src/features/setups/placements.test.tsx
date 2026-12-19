import { screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, mockApi } from '../../test/api';
import { renderWithProviders, setLanguages } from '../../test/render';
import { SetupsOfMember, SetupsOfProject } from './placements';
import { SetupTile } from './SetupTile';
import { page, summary } from './testFixtures';

/** Renders once the list has answered, so that « nothing » is a result and not a wait. */
async function settled(ui: ReactElement, items = [summary()]) {
  const fetchMock = mockApi({ 'GET /setups': () => page(items) });
  const view = renderWithProviders(ui);
  await waitFor(() => {
    expect(callsTo(fetchMock, 'GET /setups')).toHaveLength(1);
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { ...view, query: new URL(callsTo(fetchMock, 'GET /setups')[0]?.url ?? '').searchParams };
}

beforeEach(() => {
  setLanguages(['fr-FR']);
});

describe('the setups of a member', () => {
  it('are asked by author and can be added to by the member alone', async () => {
    const { query, unmount } = await settled(<SetupsOfMember username="kofi" isOwn={false} />);
    expect(query.get('author')).toBe('kofi');
    expect(screen.getByRole('region', { name: 'Façon de travailler' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Ajouter' })).toBeNull();
    unmount();
    await settled(<SetupsOfMember username="kofi" isOwn />);
    expect(screen.getByRole('link', { name: 'Ajouter' })).toBeVisible();
  });

  it('are nothing for a reader when there is none, and an invitation for the member', async () => {
    const { container, unmount } = await settled(
      <SetupsOfMember username="kofi" isOwn={false} />,
      [],
    );
    expect(container).not.toHaveTextContent('Façon de travailler');
    unmount();
    await settled(<SetupsOfMember username="kofi" isOwn />, []);
    expect(screen.getByText('Comment travaillez-vous ?')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Le raconter' })).toHaveAttribute(
      'href',
      '/connect/partager',
    );
  });
});

describe('the setups of a project', () => {
  it('are asked by repository and link to their page', async () => {
    const { query } = await settled(<SetupsOfProject githubUrl="https://github.com/nom/depot" />);
    expect(query.get('repository')).toBe('nom/depot');
    expect(screen.getByRole('region', { name: 'Comment on y travaille' })).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Un agent relit, une personne décide' }),
    ).toHaveAttribute('href', `/connect/facons/${summary().id}`);
  });

  it('are nothing when no setup names the repository', async () => {
    const { container } = await settled(
      <SetupsOfProject githubUrl="https://github.com/nom/depot" />,
      [],
    );
    expect(container).not.toHaveTextContent('Comment on y travaille');
  });
});

describe('the thumbnail of a setup', () => {
  const beads = (pieces: Partial<ReturnType<typeof summary>['pieces']>) => {
    const none = { agents: 0, skills: 0, rules: 0, hooks: 0, mcp: 0, commands: 0 };
    const { container } = renderWithProviders(
      <SetupTile setup={summary({ pieces: { ...none, ...pieces } })} />,
    );
    return [...container.querySelectorAll('circle')].map((bead) => bead.getAttribute('fill'));
  };

  it('has one bead per piece, coloured by kind', () => {
    const colors = beads({ agents: 2, hooks: 1 });
    expect(colors).toHaveLength(3);
    expect(new Set(colors).size).toBe(2);
  });

  it('shows the cover its author chose in place of the beads', () => {
    const { container } = renderWithProviders(
      <SetupTile setup={summary({ cover: { variant: 14, family: 'maps' } })} />,
    );
    expect(container.querySelector('.setups-beads')).toBeNull();
    expect(container.querySelector('[fill="#1a7a70"]')).not.toBeNull();
    expect(container.querySelector('.thumb-mark svg')).not.toBeNull();
  });

  it('stays readable with many pieces, and is only cloth without any', () => {
    expect(beads({ skills: 80 })).toHaveLength(12);
    expect(beads({ agents: 80, skills: 80, rules: 80 })).toHaveLength(28);
    expect(beads({})).toHaveLength(0);
  });
});
