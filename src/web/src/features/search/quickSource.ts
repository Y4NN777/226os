import type { SearchableItem, SearchSource } from '@astryxdesign/core/Typeahead';
import { homeItem, navSections } from '../../app/navigation';
import type { components } from '../../api/schema';
import {
  EditIcon,
  LightbulbIcon,
  SearchIcon,
  SettingsIcon,
  UserIcon,
  type SvgIcon,
} from '../../components/icons';
import { fold } from '../../components/TagField';
import type { MessageKey } from '../../i18n/messages';
import type { Params } from '../../i18n/translate';
import { searchGroups } from './hits';
import { isSearchable, normalizeQuery } from './searchQuery';

type SearchResults = components['schemas']['SearchResults'];

/** One palette entry; its `id` is the address it opens. */
export type QuickEntry = SearchableItem<{ group: string; icon: SvgIcon }>;

/* Pause after the last keystroke before a search request goes out, and the hits shown per group. */
const TYPING_PAUSE_MS = 200;
const HITS_PER_GROUP = 3;

/** The address of the full results page for a query, or of the bare search page when empty. */
export const fullSearch = (q: string) =>
  q ? `/recherche?q=${encodeURIComponent(q)}` : '/recherche';

/** Pages and actions at once; from two characters, the first results of each group as well. */
export function createQuickSource({
  t,
  username,
  load,
}: {
  t: (key: MessageKey, params?: Params) => string;
  username: string | null;
  load: (q: string) => Promise<SearchResults>;
}): SearchSource<QuickEntry> {
  const entry = (group: MessageKey, icon: SvgIcon, label: string, id: string): QuickEntry => ({
    id,
    label,
    auxiliaryData: { group: t(group), icon },
  });
  const places = [
    ...(username
      ? [
          entry('quick.group.actions', LightbulbIcon, t('shell.ask'), '/solve#ask'),
          entry('quick.group.actions', EditIcon, t('account.write'), '/ecrire'),
        ]
      : []),
    ...[homeItem, ...navSections.flatMap((section) => section.items)].flatMap((item) =>
      item.to ? [entry('quick.group.pages', item.icon, t(item.label), item.to)] : [],
    ),
    ...(username
      ? [entry('quick.group.pages', UserIcon, t('account.profile'), `/profils/${username}`)]
      : []),
    entry('quick.group.pages', SettingsIcon, t('account.settings'), '/parametres'),
  ];
  let latest = 0;
  return {
    bootstrap: () => places,
    cancel: () => {
      latest += 1;
    },
    search: async (raw) => {
      latest += 1;
      const run = latest;
      const q = normalizeQuery(raw);
      const known = places.filter((item) => fold(item.label).includes(fold(q)));
      if (!isSearchable(q)) return known;
      const all = entry('quick.group.search', SearchIcon, t('quick.all', { q }), fullSearch(q));
      await new Promise((resolve) => setTimeout(resolve, TYPING_PAUSE_MS));
      if (run !== latest) return [];
      // A failed search still leaves the pages and the way to the full results.
      const found = await load(q).catch(() => null);
      const hits = searchGroups.flatMap(({ name, label, icon, path }) =>
        (found?.groups[name]?.items ?? [])
          .slice(0, HITS_PER_GROUP)
          .map((hit) => entry(label, icon, hit.title, path(hit.id))),
      );
      return [all, ...hits, ...known];
    },
  };
}
