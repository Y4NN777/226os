import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { LinkedItems } from '../../components/LinkedItems';
import { Section } from '../../components/Section';
import { useI18n } from '../../i18n/I18nProvider';
import { searchGroups } from './hits';
import { looseQuery } from './looseQuery';
import { isSearchable, searchQuery } from './searchQuery';

const PAUSE_MS = 400;
const PER_GROUP = 2;
const MAX_ITEMS = 4;

function usePaused(value: string): string {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setPaused(value);
    }, PAUSE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return paused;
}

/**
 * Published content close to a text: shown while a question is written, and as the way on after one
 * is read. Help, never a blocker: nothing found, or a failed search, shows nothing.
 */
export function NearContent({
  text,
  title,
  exclude = [],
}: {
  text: string;
  title: string;
  /** Ids already on the page. */
  exclude?: readonly string[];
}) {
  const { t } = useI18n();
  const q = looseQuery(usePaused(text));
  const { data } = useQuery({ ...searchQuery(q), enabled: isSearchable(q) });
  const items = searchGroups
    .flatMap(({ name, kind, path }) =>
      (data?.groups[name]?.items ?? [])
        .filter((hit) => !exclude.includes(hit.id))
        .slice(0, PER_GROUP)
        .map((hit) => ({
          key: hit.id,
          kind: t(kind),
          title: hit.title,
          href: path(hit.id),
          lang: hit.lang ?? undefined,
        })),
    )
    .slice(0, MAX_ITEMS);
  if (!isSearchable(q) || items.length === 0) return null;
  return (
    <Section as="aside" title={title} isPanel>
      <LinkedItems items={items} />
    </Section>
  );
}
