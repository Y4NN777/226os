import type { ReactNode } from 'react';
import { CardGrid } from './CardGrid';
import { List } from './List';
import type { ListView } from './useListView';

/** The same rows as a list or as cards: the picture that leads a row becomes the cover of its card. */
export function ResultList({
  view,
  label,
  children,
}: {
  view: ListView;
  label: string;
  children: ReactNode;
}) {
  return view === 'cards' ? (
    <CardGrid label={label}>{children}</CardGrid>
  ) : (
    <List label={label}>{children}</List>
  );
}
