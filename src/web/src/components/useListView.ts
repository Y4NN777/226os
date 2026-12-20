import { useState } from 'react';
import { readStorage, writeStorage } from '../app/storage';

/** How a results list is laid out. */
export type ListView = 'cards' | 'list';

/** The pages that offer the switch; each remembers its own choice, in this browser only. */
export type ViewPage = 'build' | 'discover' | 'learn' | 'solve' | 'connect';

/** What a page shows before anybody chose: covers and faces as cards, texts to read as a list. */
const DEFAULT_VIEW: Record<ViewPage, ListView> = {
  build: 'cards',
  connect: 'cards',
  discover: 'list',
  learn: 'list',
  solve: 'list',
};

/** A value from storage or from a control: anything but the two views is dropped. */
export function parseView(raw: unknown): ListView | undefined {
  return raw === 'cards' || raw === 'list' ? raw : undefined;
}

const storageKey = (page: ViewPage) => `tiseo.view.${page}`;

/** The view of a list page and the way to change it. The choice is kept in this browser. */
export function useListView(page: ViewPage): [ListView, (next: ListView) => void] {
  const [view, setView] = useState<ListView>(
    () => parseView(readStorage(storageKey(page))) ?? DEFAULT_VIEW[page],
  );
  return [
    view,
    (next) => {
      writeStorage(storageKey(page), next);
      setView(next);
    },
  ];
}
