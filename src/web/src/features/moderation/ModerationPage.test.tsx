import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { callsTo, memberAccount, memberSession, mockApi, problemResponse } from '../../test/api';
import { stubDialog } from '../../test/dialog';
import { jsonResponse, renderApp, setLanguages } from '../../test/render';
import type { ReportedItem } from './queries';

const queue = 'GET /moderation/content-reports';
const moderator = {
  ...memberSession,
  user: { ...memberAccount, roles: ['member' as const, 'moderator' as const] },
};

function item(n: number, overrides: Partial<ReportedItem> = {}): ReportedItem {
  return {
    report_id: `f3000000-0000-4000-8000-00000000000${String(n)}`,
    target_type: 'message',
    target_id: `f4000000-0000-4000-8000-00000000000${String(n)}`,
    text: `Texte ${String(n)}`,
    state: 'visible',
    report_count: 1,
    reports: [{ reason: 'spam', created_at: '2026-12-19T09:00:00Z' }],
    ...overrides,
  };
}
const decisionOf = (n: number) => `POST /moderation/content-reports/${item(n).report_id}/decision`;

async function open(routes: Parameters<typeof mockApi>[0], session: unknown = moderator) {
  const fetchMock = mockApi({ 'GET /auth/session': () => jsonResponse(session), ...routes });
  const user = userEvent.setup({ delay: null });
  await renderApp('/moderation');
  await screen.findByRole('heading', { level: 1, name: 'Modération' });
  return { fetchMock, user };
}

describe('the moderation page', () => {
  beforeEach(() => {
    setLanguages(['fr-FR']);
    stubDialog();
  });

  it('shows the reported text as plain text, with its reasons', async () => {
    const text = '<img src=x> [piège](https://mal.example) **gras**';
    await open({
      [queue]: () =>
        jsonResponse({
          items: [
            item(1, {
              text,
              report_count: 2,
              reports: [
                { reason: 'spam', comment: 'Encore.', created_at: '2026-12-19T09:00:00Z' },
                { reason: 'other', created_at: '2026-12-19T10:00:00Z' },
              ],
            }),
          ],
        }),
    });
    const quote = await screen.findByText(text);
    const row = quote.closest('.ui-row') as HTMLElement;
    expect(row.querySelector('img, a, strong')).toBeNull();
    expect(row).toHaveTextContent('Message d’un canal');
    expect(row).toHaveTextContent('2 signalements');
    expect(row).toHaveTextContent('Publicité');
    expect(row).toHaveTextContent('Encore.');
    expect(row).toHaveTextContent('Autre raison');
  });

  it('hides with a written reason, confirms, and reads the queue again', async () => {
    let items = [item(1), item(2, { target_type: 'reading' })];
    const { fetchMock, user } = await open({
      [queue]: () => jsonResponse({ items }),
      [decisionOf(1)]: () => {
        items = [item(2)];
        return new Response(null, { status: 204 });
      },
    });
    const row = (await screen.findByText('Texte 1')).closest('.ui-row') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Masquer' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Masquer ce contenu' }));
    expect(dialog.getByText(/Il reste visible pour son auteur/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Masquer' }));
    expect(await dialog.findByText('De 3 à 500 caractères.')).toBeInTheDocument();
    expect(callsTo(fetchMock, decisionOf(1))).toHaveLength(0);
    await user.type(dialog.getByRole('textbox', { name: /Motif de la décision/ }), ' Insulte ');
    await user.click(dialog.getByRole('button', { name: 'Masquer' }));
    expect((await screen.findByText('Contenu masqué')).closest('[role="status"]')).toHaveFocus();
    expect(await callsTo(fetchMock, decisionOf(1))[0]?.json()).toEqual({
      decision: 'hide',
      reason: 'Insulte',
    });
    await waitFor(() => {
      expect(screen.queryByText('Texte 1')).toBeNull();
    });
    expect(screen.getByText('Texte 2')).toBeVisible();
  });

  it('only dismisses what is no longer there, and says when somebody else decided first', async () => {
    const { user } = await open({
      [queue]: () => jsonResponse({ items: [item(1, { state: 'gone', text: '' })] }),
      [decisionOf(1)]: () => problemResponse(409, 'STATE_CONFLICT'),
    });
    expect(await screen.findByText('Le texte n’est plus conservé.')).toBeVisible();
    expect(screen.getByText('Déjà retiré du site')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Masquer' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Classer sans suite' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Classer sans suite' }));
    await user.type(dialog.getByRole('textbox', { name: /Motif de la décision/ }), 'Rien à redire');
    await user.click(dialog.getByRole('button', { name: 'Classer sans suite' }));
    expect(await screen.findByText(/a déjà été traité/)).toBeInTheDocument();
  });

  it.each([
    ['question', 'Question', /ses réponses avec elle/],
    ['answer', 'Réponse', /redevient sans solution/],
    ['article', 'Article', /Il disparaît pour tout le monde/],
    ['project', 'Projet', /ses besoins et ses canaux/],
  ] as const)('names a reported %s and says what hiding it does', async (kind, name, effect) => {
    const { user } = await open({
      [queue]: () => jsonResponse({ items: [item(1, { target_type: kind })] }),
    });
    const row = (await screen.findByText('Texte 1')).closest('.ui-row') as HTMLElement;
    expect(within(row).getByText(name)).toBeVisible();
    await user.click(within(row).getByRole('button', { name: 'Masquer' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Masquer ce contenu' }));
    expect(dialog.getByText(effect)).toBeVisible();
  });

  it('shows the start of a long text, then all of it on demand', async () => {
    const text = `${'a'.repeat(1500)}zzfin`;
    const { user } = await open({
      [queue]: () => jsonResponse({ items: [item(1, { text, target_type: 'article' })] }),
    });
    const more = await screen.findByRole('button', { name: 'Afficher tout le texte' });
    expect(document.body).not.toHaveTextContent('zzfin');
    await user.click(more);
    expect(screen.getByText(text)).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Afficher tout le texte' })).toBeNull();
  });

  it('is calm when nothing is reported, and says when the queue cannot be read', async () => {
    let isDown = true;
    const { user } = await open({
      [queue]: () =>
        isDown ? problemResponse(503, 'SERVICE_UNAVAILABLE') : jsonResponse({ items: [] }),
    });
    const retry = await screen.findByRole('button', { name: 'Réessayer' });
    isDown = false;
    await user.click(retry);
    expect(await screen.findByText('Aucun signalement ouvert')).toBeVisible();
  });

  it('asks nothing for anybody else, and offers no link to it', async () => {
    const { fetchMock, user } = await open(
      { [queue]: () => jsonResponse({ items: [item(1)] }) },
      memberSession,
    );
    expect(await screen.findByText('Cette page est réservée à la modération')).toBeVisible();
    expect(callsTo(fetchMock, queue)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Awa Traoré' }));
    expect(await screen.findByRole('menuitem', { name: 'Paramètres' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Modération' })).toBeNull();
  });

  it('is reached from the account menu of a moderator', async () => {
    const { user } = await open({ [queue]: () => jsonResponse({ items: [] }) });
    await user.click(screen.getByRole('button', { name: 'Awa Traoré' }));
    expect(await screen.findByRole('menuitem', { name: 'Modération' })).toBeInTheDocument();
  });
});
